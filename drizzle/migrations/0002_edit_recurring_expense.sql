-- Edit a repeating expense for "this and following" or "all occurrences",
-- including its repeat settings, with Undo.
--
-- * Description, amount, currency, category, payer and split change on the
--   chosen occurrences and on the series, so later copies use them too.
-- * A new date or repeat rule replaces the chosen occurrences with the new
--   schedule, starting from the first chosen one ("Never" stops the repeat).
-- * "This and following" from the middle of a series ends the old series
--   just before the chosen occurrence and continues in a new one.

-- What a series looked like before an edit, so Undo can put it back.
CREATE TABLE IF NOT EXISTS public.expense_edit_undos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  new_series uuid,
  rows jsonb NOT NULL,
  splits jsonb NOT NULL,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Only the functions below read or write it.
ALTER TABLE public.expense_edit_undos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expense_edit_undos FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.edit_expense_series(
  _expense_id uuid,
  _scope text,
  _fields jsonb,
  _splits jsonb,
  _rule jsonb,
  _expense_date timestamptz
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.expenses%ROWTYPE;   -- the occurrence being edited
  t public.expenses%ROWTYPE;   -- its series
  p public.expenses%ROWTYPE;   -- first occurrence the edit applies to
  tz text;
  split boolean;
  changed boolean;
  new_start timestamptz;
  new_count int;
  target_series uuid;
  target_tpl uuid;
  undo_id uuid;
  n_freq text := NULLIF(_rule->>'freq', '');
  n_interval int := COALESCE((_rule->>'interval')::int, 1);
  n_count int := (_rule->>'count')::int;
  n_until timestamptz := (_rule->>'until')::timestamptz;
BEGIN
  IF _scope NOT IN ('following', 'all') THEN RAISE EXCEPTION 'Unknown scope'; END IF;

  SELECT * INTO r FROM public.expenses
    WHERE id = _expense_id AND deleted_at IS NULL AND NOT is_template;
  IF NOT FOUND OR r.series_id IS NULL THEN RAISE EXCEPTION 'Expense not found'; END IF;
  IF NOT public.is_unit_member(r.unit_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;

  SELECT * INTO t FROM public.expenses
    WHERE series_id = r.series_id AND is_template AND deleted_at IS NULL
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This expense no longer repeats'; END IF;

  SELECT COALESCE(default_timezone, 'UTC') INTO tz FROM public.units WHERE id = r.unit_id;
  tz := COALESCE(tz, 'UTC');

  IF _scope = 'all' THEN
    SELECT * INTO p FROM public.expenses
      WHERE series_id = r.series_id AND NOT is_template AND deleted_at IS NULL
      ORDER BY expense_date, occurrence_index
      LIMIT 1;
  ELSE
    p := r;
  END IF;

  split := EXISTS (
    SELECT 1 FROM public.expenses
    WHERE series_id = r.series_id AND NOT is_template AND deleted_at IS NULL
      AND expense_date < p.expense_date
  );
  new_start := p.expense_date + (_expense_date - r.expense_date);
  changed := _expense_date <> r.expense_date
    OR n_freq IS DISTINCT FROM t.recurrence_freq
    OR n_interval <> t.recurrence_interval
    OR n_count IS DISTINCT FROM t.recurrence_count
    OR n_until IS DISTINCT FROM t.recurrence_until;

  INSERT INTO public.expense_edit_undos(unit_id, rows, splits)
  SELECT r.unit_id,
    (SELECT jsonb_agg(to_jsonb(e)) FROM public.expenses e WHERE e.series_id = r.series_id),
    (SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
       FROM public.expense_splits s JOIN public.expenses e ON e.id = s.expense_id
       WHERE e.series_id = r.series_id)
  RETURNING id INTO undo_id;
  DELETE FROM public.expense_edit_undos WHERE created_at < now() - interval '1 day';

  IF split THEN
    -- End the old series just before p and carry on in a new one with the
    -- same schedule, so unchanged dates stay where they were.
    target_series := gen_random_uuid();
    UPDATE public.expenses SET
      next_occurrence_at = NULL,
      recurrence_count = CASE WHEN recurrence_count IS NOT NULL THEN p.occurrence_index END,
      recurrence_until = CASE WHEN recurrence_count IS NULL THEN p.expense_date - interval '1 millisecond' END
    WHERE id = t.id;

    INSERT INTO public.expenses(
      unit_id, description, amount, paid_by, created_by, currency, category,
      expense_date, series_id, is_template,
      recurrence_freq, recurrence_interval, recurrence_count, recurrence_until,
      recurrence_start, occurrence_index, next_occurrence_at
    ) VALUES (
      t.unit_id, t.description, t.amount, t.paid_by, t.created_by, t.currency, t.category,
      p.expense_date, target_series, true,
      t.recurrence_freq, t.recurrence_interval, t.recurrence_count, t.recurrence_until,
      t.recurrence_start, t.occurrence_index, t.next_occurrence_at
    ) RETURNING id INTO target_tpl;

    UPDATE public.expenses SET series_id = target_series
      WHERE series_id = r.series_id AND NOT is_template AND deleted_at IS NULL
        AND expense_date >= p.expense_date;
  ELSE
    target_series := r.series_id;
    target_tpl := t.id;
  END IF;

  -- The new details, on the series and every occurrence it now holds.
  UPDATE public.expenses SET
    description = _fields->>'description',
    amount = (_fields->>'amount')::numeric,
    currency = _fields->>'currency',
    category = NULLIF(_fields->>'category', ''),
    paid_by = (_fields->>'paid_by')::uuid
  WHERE series_id = target_series AND deleted_at IS NULL;

  DELETE FROM public.expense_splits
    WHERE expense_id IN (
      SELECT id FROM public.expenses WHERE series_id = target_series AND deleted_at IS NULL
    );
  INSERT INTO public.expense_splits(expense_id, unit_id, user_id, percentage, is_template)
  SELECT e.id, e.unit_id, s.user_id, s.percentage, e.is_template
  FROM public.expenses e
  CROSS JOIN jsonb_to_recordset(_splits) AS s(user_id uuid, percentage numeric)
  WHERE e.series_id = target_series AND e.deleted_at IS NULL AND s.percentage > 0;

  IF changed AND n_freq IS NULL THEN
    -- Stop repeating. "All" keeps the expenses so far (moved by any date
    -- change); "this and following" keeps the chosen one as the last.
    IF _scope = 'all' THEN
      UPDATE public.expenses SET expense_date = expense_date + (_expense_date - r.expense_date)
        WHERE series_id = target_series AND NOT is_template AND deleted_at IS NULL;
    ELSE
      UPDATE public.expenses SET deleted_at = now()
        WHERE series_id = target_series AND NOT is_template AND deleted_at IS NULL AND id <> p.id;
      UPDATE public.expenses SET expense_date = new_start WHERE id = p.id;
    END IF;
    UPDATE public.expenses SET
      next_occurrence_at = NULL,
      recurrence_count = NULL,
      recurrence_until = (
        SELECT max(expense_date) FROM public.expenses
        WHERE series_id = target_series AND NOT is_template AND deleted_at IS NULL
      )
    WHERE id = target_tpl;
  ELSIF changed THEN
    -- Replace the chosen occurrences with the new schedule from p onwards.
    UPDATE public.expenses SET deleted_at = now()
      WHERE series_id = target_series AND NOT is_template AND deleted_at IS NULL AND id <> p.id;
    UPDATE public.expenses SET expense_date = new_start, occurrence_index = 0 WHERE id = p.id;

    -- An unchanged count still means the whole series, so a new series
    -- after a split gets what is left of it.
    new_count := CASE
      WHEN split AND n_count IS NOT NULL AND n_count = t.recurrence_count
        THEN GREATEST(1, n_count - p.occurrence_index)
      ELSE n_count
    END;

    UPDATE public.expenses SET
      expense_date = new_start,
      recurrence_freq = n_freq,
      recurrence_interval = n_interval,
      recurrence_count = new_count,
      recurrence_until = n_until,
      recurrence_start = new_start,
      occurrence_index = 1,
      next_occurrence_at = public.expense_occurrence_at(new_start, n_freq, n_interval, 1, tz)
    WHERE id = target_tpl;

    -- Add the new dates up to today, or close a series that is already done.
    PERFORM public.materialize_expense_series(target_tpl);
  END IF;

  UPDATE public.expense_edit_undos
    SET new_series = CASE WHEN split THEN target_series END
    WHERE id = undo_id;
  RETURN undo_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.undo_expense_edit(_undo uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  u public.expense_edit_undos%ROWTYPE;
BEGIN
  SELECT * INTO u FROM public.expense_edit_undos WHERE id = _undo FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nothing to undo'; END IF;
  IF NOT public.is_unit_member(u.unit_id) THEN RAISE EXCEPTION 'Not allowed'; END IF;

  -- Rows the edit added: the new series and the new schedule's expenses.
  UPDATE public.expenses SET deleted_at = now()
  WHERE deleted_at IS NULL
    AND (
      series_id = u.new_series
      OR series_id IN (SELECT (x->>'series_id')::uuid FROM jsonb_array_elements(u.rows) x)
    )
    AND id NOT IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(u.rows) x);

  UPDATE public.expenses e SET
    description = s.description,
    amount = s.amount,
    currency = s.currency,
    category = s.category,
    paid_by = s.paid_by,
    expense_date = s.expense_date,
    deleted_at = s.deleted_at,
    series_id = s.series_id,
    occurrence_index = s.occurrence_index,
    recurrence_freq = s.recurrence_freq,
    recurrence_interval = s.recurrence_interval,
    recurrence_count = s.recurrence_count,
    recurrence_until = s.recurrence_until,
    recurrence_start = s.recurrence_start,
    next_occurrence_at = s.next_occurrence_at
  FROM jsonb_populate_recordset(NULL::public.expenses, u.rows) s
  WHERE e.id = s.id;

  DELETE FROM public.expense_splits
    WHERE expense_id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(u.rows) x);
  INSERT INTO public.expense_splits(id, expense_id, unit_id, user_id, percentage, is_template)
  SELECT id, expense_id, unit_id, user_id, percentage, is_template
  FROM jsonb_populate_recordset(NULL::public.expense_splits, u.splits);

  DELETE FROM public.expense_edit_undos WHERE id = _undo;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_expense_series(uuid, text, jsonb, jsonb, jsonb, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.undo_expense_edit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_expense_series(uuid, text, jsonb, jsonb, jsonb, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.undo_expense_edit(uuid) TO authenticated;
