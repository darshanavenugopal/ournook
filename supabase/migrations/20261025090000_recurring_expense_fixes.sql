-- Recurring expense fixes.
-- * Saving a recurring expense no longer adds the first expense twice
--   (the app added it and the job added it again).
-- * Repeats follow the chosen expense date, in the nook's time zone, and
--   each date is worked out from the start so month ends don't slide
--   (31 Jan, 28 Feb, 31 Mar instead of 31 Jan, 28 Feb, 28 Mar).
-- * "Ends after N times" counts occurrences, not rows.
-- * Copies keep their category.
-- * "This and following" goes by the expense date, and deletes return the
--   rows they removed so the app can undo them.
-- * Saving a recurring expense is one call, and only the scheduler can run
--   the job.

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS recurrence_start timestamptz,
  ADD COLUMN IF NOT EXISTS occurrence_index int NOT NULL DEFAULT 0;

-- Date of occurrence _n of a series that starts at _start, stepped on the
-- nook's local calendar.
CREATE OR REPLACE FUNCTION public.expense_occurrence_at(
  _start timestamptz, _freq text, _interval int, _n int, _tz text
) RETURNS timestamptz
LANGUAGE sql STABLE
AS $$
  SELECT ((_start AT TIME ZONE _tz) + CASE _freq
    WHEN 'daily'   THEN make_interval(days => _interval * _n)
    WHEN 'weekly'  THEN make_interval(weeks => _interval * _n)
    WHEN 'monthly' THEN make_interval(months => _interval * _n)
    WHEN 'yearly'  THEN make_interval(years => _interval * _n)
  END) AT TIME ZONE _tz;
$$;

-- Add every occurrence of one series that is due, then point the series at
-- the next one (or end it).
CREATE OR REPLACE FUNCTION public.materialize_expense_series(_template uuid)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.expenses%ROWTYPE;
  tz text;
  new_id uuid;
  created_count int := 0;
BEGIN
  SELECT * INTO t FROM public.expenses
    WHERE id = _template AND is_template AND deleted_at IS NULL AND recurrence_freq IS NOT NULL
    FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 0; END IF;

  SELECT COALESCE(default_timezone, 'UTC') INTO tz FROM public.units WHERE id = t.unit_id;
  tz := COALESCE(tz, 'UTC');

  LOOP
    IF t.next_occurrence_at IS NULL THEN EXIT; END IF;
    IF (t.recurrence_count IS NOT NULL AND t.occurrence_index >= t.recurrence_count)
       OR (t.recurrence_until IS NOT NULL AND t.next_occurrence_at > t.recurrence_until) THEN
      t.next_occurrence_at := NULL;
      EXIT;
    END IF;
    -- Stop at the first future date; the cap keeps one run bounded.
    EXIT WHEN t.next_occurrence_at > now() OR created_count >= 500;

    INSERT INTO public.expenses(
      unit_id, description, amount, paid_by, created_by, currency, category,
      status, created_at, expense_date, series_id, is_template, occurrence_index
    ) VALUES (
      t.unit_id, t.description, t.amount, t.paid_by, t.created_by, t.currency, t.category,
      'open', t.next_occurrence_at, t.next_occurrence_at, t.series_id, false, t.occurrence_index
    ) RETURNING id INTO new_id;

    INSERT INTO public.expense_splits(expense_id, unit_id, user_id, percentage, is_template)
    SELECT new_id, unit_id, user_id, percentage, false
    FROM public.expense_splits
    WHERE expense_id = t.id AND is_template = true;

    created_count := created_count + 1;
    t.occurrence_index := t.occurrence_index + 1;
    t.next_occurrence_at := public.expense_occurrence_at(
      t.recurrence_start, t.recurrence_freq, t.recurrence_interval, t.occurrence_index, tz);
  END LOOP;

  UPDATE public.expenses
    SET occurrence_index = t.occurrence_index, next_occurrence_at = t.next_occurrence_at
    WHERE id = t.id;

  RETURN created_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.materialize_due_expenses()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tid uuid;
  created_count int := 0;
BEGIN
  FOR tid IN
    SELECT id FROM public.expenses
    WHERE is_template = true
      AND recurrence_freq IS NOT NULL
      AND deleted_at IS NULL
      AND next_occurrence_at IS NOT NULL
      AND next_occurrence_at <= now()
  LOOP
    created_count := created_count + public.materialize_expense_series(tid);
  END LOOP;
  RETURN created_count;
END;
$$;

-- Save a recurring expense: the series, its first expense and their splits
-- in one go. The first expense is occurrence 0, so the series starts at 1.
CREATE OR REPLACE FUNCTION public.create_recurring_expense(
  _unit_id uuid,
  _description text,
  _amount numeric,
  _currency text,
  _category text,
  _paid_by uuid,
  _expense_date timestamptz,
  _freq text,
  _interval int,
  _count int,
  _until timestamptz,
  _splits jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tz text;
  series uuid := gen_random_uuid();
  tpl_id uuid;
  first_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_unit_member(_unit_id) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  SELECT COALESCE(default_timezone, 'UTC') INTO tz FROM public.units WHERE id = _unit_id;
  tz := COALESCE(tz, 'UTC');

  INSERT INTO public.expenses(
    unit_id, description, amount, paid_by, created_by, currency, category,
    expense_date, series_id, is_template,
    recurrence_freq, recurrence_interval, recurrence_count, recurrence_until,
    recurrence_start, occurrence_index, next_occurrence_at
  ) VALUES (
    _unit_id, _description, _amount, _paid_by, auth.uid(), _currency, _category,
    _expense_date, series, true,
    _freq, COALESCE(_interval, 1), _count, _until,
    _expense_date, 1, public.expense_occurrence_at(_expense_date, _freq, COALESCE(_interval, 1), 1, tz)
  ) RETURNING id INTO tpl_id;

  INSERT INTO public.expenses(
    unit_id, description, amount, paid_by, created_by, currency, category,
    expense_date, series_id, is_template, occurrence_index
  ) VALUES (
    _unit_id, _description, _amount, _paid_by, auth.uid(), _currency, _category,
    _expense_date, series, false, 0
  ) RETURNING id INTO first_id;

  INSERT INTO public.expense_splits(expense_id, unit_id, user_id, percentage, is_template)
  SELECT e.id, _unit_id, s.user_id, s.percentage, e.id = tpl_id
  FROM jsonb_to_recordset(_splits) AS s(user_id uuid, percentage numeric)
  CROSS JOIN (VALUES (tpl_id), (first_id)) AS e(id)
  WHERE s.percentage > 0;

  -- A start date in the past adds the occurrences missed up to today, and a
  -- series that ends after one time is closed straight away.
  PERFORM public.materialize_expense_series(tpl_id);

  RETURN series;
END;
$$;

-- Deletes return the ids they removed so Undo can bring exactly those back.
DROP FUNCTION IF EXISTS public.soft_delete_expenses_future(uuid, timestamptz);
CREATE FUNCTION public.soft_delete_expenses_future(_series uuid, _from timestamptz)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE u uuid; ids uuid[];
BEGIN
  SELECT unit_id INTO u FROM public.expenses WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  -- The series itself (so nothing new is added) and every expense dated on
  -- or after the chosen one.
  WITH d AS (
    UPDATE public.expenses SET deleted_at = now()
      WHERE series_id = _series
        AND deleted_at IS NULL
        AND (is_template = true OR expense_date >= _from)
      RETURNING id
  )
  SELECT array_agg(id) INTO ids FROM d;
  RETURN COALESCE(ids, '{}');
END; $$;

DROP FUNCTION IF EXISTS public.soft_delete_series_expense(uuid);
CREATE FUNCTION public.soft_delete_series_expense(_series uuid)
RETURNS uuid[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE u uuid; ids uuid[];
BEGIN
  SELECT unit_id INTO u FROM public.expenses WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  WITH d AS (
    UPDATE public.expenses SET deleted_at = now()
      WHERE series_id = _series AND deleted_at IS NULL
      RETURNING id
  )
  SELECT array_agg(id) INTO ids FROM d;
  RETURN COALESCE(ids, '{}');
END; $$;

-- Undo for the deletes above. A restored series skips the dates that passed
-- while it was deleted instead of adding them all at once.
CREATE OR REPLACE FUNCTION public.restore_expenses(_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.expenses%ROWTYPE;
  tz text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.expenses
    WHERE id = ANY(_ids) AND NOT public.is_unit_member(unit_id)
  ) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  UPDATE public.expenses SET deleted_at = NULL WHERE id = ANY(_ids);

  FOR t IN
    SELECT * FROM public.expenses
    WHERE id = ANY(_ids) AND is_template AND next_occurrence_at IS NOT NULL
      AND next_occurrence_at <= now() AND recurrence_start IS NOT NULL
    FOR UPDATE
  LOOP
    SELECT COALESCE(default_timezone, 'UTC') INTO tz FROM public.units WHERE id = t.unit_id;
    tz := COALESCE(tz, 'UTC');
    WHILE t.next_occurrence_at <= now() LOOP
      t.occurrence_index := t.occurrence_index + 1;
      t.next_occurrence_at := public.expense_occurrence_at(
        t.recurrence_start, t.recurrence_freq, t.recurrence_interval, t.occurrence_index, tz);
    END LOOP;
    UPDATE public.expenses
      SET occurrence_index = t.occurrence_index, next_occurrence_at = t.next_occurrence_at
      WHERE id = t.id;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.materialize_expense_series(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.materialize_due_expenses() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_recurring_expense(uuid, text, numeric, text, text, uuid, timestamptz, text, int, int, timestamptz, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.soft_delete_expenses_future(uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.soft_delete_series_expense(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_expenses(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_recurring_expense(uuid, text, numeric, text, text, uuid, timestamptz, text, int, int, timestamptz, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.soft_delete_expenses_future(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.soft_delete_series_expense(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_expenses(uuid[]) TO authenticated;

-- ---------------------------------------------------------------------------
-- Clean up existing series.

-- The duplicate first expense: the job's copy (its created_at equals its
-- expense_date) dated within a few minutes of when the app saved the first
-- expense (the app's row has a created_at of its own). Soft-deleted, so it
-- can be restored.
CREATE TEMP TABLE _expense_dups AS
SELECT j.id
FROM public.expenses j
JOIN public.expenses f
  ON f.series_id = j.series_id
 AND NOT f.is_template
 AND f.created_at <> f.expense_date
WHERE NOT j.is_template
  AND j.deleted_at IS NULL
  AND j.created_at = j.expense_date
  AND abs(extract(epoch FROM j.expense_date - f.created_at)) < 300;

UPDATE public.expenses SET deleted_at = now()
  WHERE id IN (SELECT id FROM _expense_dups);

-- Number existing occurrences in date order.
UPDATE public.expenses e SET occurrence_index = n.idx
FROM (
  SELECT id, row_number() OVER (PARTITION BY series_id ORDER BY expense_date, created_at) - 1 AS idx
  FROM public.expenses
  WHERE series_id IS NOT NULL AND NOT is_template AND id NOT IN (SELECT id FROM _expense_dups)
) n
WHERE e.id = n.id;

-- Series start at their chosen date and continue after the occurrences they
-- already have.
UPDATE public.expenses t SET
  recurrence_start = COALESCE(t.recurrence_start, t.expense_date),
  occurrence_index = (
    SELECT count(*) FROM public.expenses r
    WHERE r.series_id = t.series_id AND NOT r.is_template
      AND r.id NOT IN (SELECT id FROM _expense_dups)
  )
WHERE t.is_template;

UPDATE public.expenses t SET next_occurrence_at = public.expense_occurrence_at(
  t.recurrence_start, t.recurrence_freq, t.recurrence_interval, t.occurrence_index,
  COALESCE((SELECT default_timezone FROM public.units u WHERE u.id = t.unit_id), 'UTC'))
WHERE t.is_template AND t.next_occurrence_at IS NOT NULL AND t.recurrence_freq IS NOT NULL;

-- Give copies the category of their series.
UPDATE public.expenses r SET category = t.category
FROM public.expenses t
WHERE t.series_id = r.series_id
  AND t.is_template
  AND NOT r.is_template
  AND r.category IS NULL
  AND t.category IS NOT NULL
  AND r.created_at = r.expense_date;

DROP TABLE _expense_dups;

-- Run the job hourly so a copy shows up on its day rather than the next.
SELECT cron.unschedule('materialize-recurring-expenses')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'materialize-recurring-expenses');

SELECT cron.schedule(
  'materialize-recurring-expenses',
  '5 * * * *',
  $$SELECT public.materialize_due_expenses();$$
);
