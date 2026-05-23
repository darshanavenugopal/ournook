
ALTER TABLE public.expenses
  ADD COLUMN expense_date timestamptz NOT NULL DEFAULT now();

UPDATE public.expenses SET expense_date = created_at;

CREATE INDEX IF NOT EXISTS expenses_unit_date_idx
  ON public.expenses(unit_id, expense_date DESC);

CREATE OR REPLACE FUNCTION public.materialize_due_expenses()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t public.expenses%ROWTYPE;
  new_id uuid;
  created_count int := 0;
  occ_count int;
BEGIN
  FOR t IN
    SELECT * FROM public.expenses
    WHERE is_template = true
      AND recurrence_freq IS NOT NULL
      AND deleted_at IS NULL
      AND next_occurrence_at IS NOT NULL
      AND next_occurrence_at <= now()
  LOOP
    SELECT count(*) INTO occ_count FROM public.expenses
      WHERE series_id = t.series_id AND is_template = false;

    IF t.recurrence_count IS NOT NULL AND occ_count >= t.recurrence_count THEN
      UPDATE public.expenses SET next_occurrence_at = NULL WHERE id = t.id;
      CONTINUE;
    END IF;

    IF t.recurrence_until IS NOT NULL AND t.next_occurrence_at > t.recurrence_until THEN
      UPDATE public.expenses SET next_occurrence_at = NULL WHERE id = t.id;
      CONTINUE;
    END IF;

    INSERT INTO public.expenses(
      unit_id, description, amount, paid_by, created_by, currency,
      status, created_at, expense_date, series_id, is_template
    ) VALUES (
      t.unit_id, t.description, t.amount, t.paid_by, t.created_by, t.currency,
      'open', t.next_occurrence_at, t.next_occurrence_at, t.series_id, false
    ) RETURNING id INTO new_id;

    INSERT INTO public.expense_splits(expense_id, unit_id, user_id, percentage, is_template)
    SELECT new_id, unit_id, user_id, percentage, false
    FROM public.expense_splits
    WHERE expense_id = t.id AND is_template = true;

    created_count := created_count + 1;

    UPDATE public.expenses
    SET next_occurrence_at = public.next_occurrence(t.recurrence_freq, t.recurrence_interval, t.next_occurrence_at)
    WHERE id = t.id;
  END LOOP;

  RETURN created_count;
END;
$function$;
