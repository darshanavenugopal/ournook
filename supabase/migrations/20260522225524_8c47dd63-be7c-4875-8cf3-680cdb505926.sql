
-- 1. Recurrence columns on expenses, events, reminders
ALTER TABLE public.expenses
  ADD COLUMN recurrence_freq text,
  ADD COLUMN recurrence_interval int NOT NULL DEFAULT 1,
  ADD COLUMN recurrence_count int,
  ADD COLUMN recurrence_until timestamptz,
  ADD COLUMN series_id uuid,
  ADD COLUMN is_template boolean NOT NULL DEFAULT false,
  ADD COLUMN next_occurrence_at timestamptz,
  ADD CONSTRAINT expenses_recurrence_freq_chk
    CHECK (recurrence_freq IS NULL OR recurrence_freq IN ('daily','weekly','monthly','yearly')),
  ADD CONSTRAINT expenses_recurrence_end_chk
    CHECK (recurrence_count IS NULL OR recurrence_until IS NULL);

ALTER TABLE public.events
  ADD COLUMN recurrence_freq text,
  ADD COLUMN recurrence_interval int NOT NULL DEFAULT 1,
  ADD COLUMN recurrence_count int,
  ADD COLUMN recurrence_until timestamptz,
  ADD COLUMN series_id uuid,
  ADD COLUMN is_template boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT events_recurrence_freq_chk
    CHECK (recurrence_freq IS NULL OR recurrence_freq IN ('daily','weekly','monthly','yearly')),
  ADD CONSTRAINT events_recurrence_end_chk
    CHECK (recurrence_count IS NULL OR recurrence_until IS NULL);

ALTER TABLE public.reminders
  ADD COLUMN recurrence_freq text,
  ADD COLUMN recurrence_interval int NOT NULL DEFAULT 1,
  ADD COLUMN recurrence_count int,
  ADD COLUMN recurrence_until timestamptz,
  ADD COLUMN series_id uuid,
  ADD COLUMN is_template boolean NOT NULL DEFAULT false,
  ADD COLUMN occurrence_index int NOT NULL DEFAULT 0,
  ADD CONSTRAINT reminders_recurrence_freq_chk
    CHECK (recurrence_freq IS NULL OR recurrence_freq IN ('daily','weekly','monthly','yearly')),
  ADD CONSTRAINT reminders_recurrence_end_chk
    CHECK (recurrence_count IS NULL OR recurrence_until IS NULL);

ALTER TABLE public.expense_splits
  ADD COLUMN is_template boolean NOT NULL DEFAULT false;

-- 2. Helper: next occurrence timestamp
CREATE OR REPLACE FUNCTION public.next_occurrence(
  _freq text, _interval int, _from timestamptz
) RETURNS timestamptz
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE _freq
    WHEN 'daily'   THEN _from + (_interval || ' days')::interval
    WHEN 'weekly'  THEN _from + (_interval || ' weeks')::interval
    WHEN 'monthly' THEN _from + (_interval || ' months')::interval
    WHEN 'yearly'  THEN _from + (_interval || ' years')::interval
    ELSE NULL
  END;
$$;

-- 3. Trigger: when a recurring reminder is completed, create the next occurrence
CREATE OR REPLACE FUNCTION public.create_next_reminder_occurrence()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  next_due timestamptz;
  next_idx int;
  series uuid;
BEGIN
  -- only act when transitioning to completed and recurrence is set
  IF NEW.completed_at IS NULL OR OLD.completed_at IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.recurrence_freq IS NULL OR NEW.due_at IS NULL THEN RETURN NEW; END IF;

  next_idx := NEW.occurrence_index + 1;

  -- Stop if count limit reached
  IF NEW.recurrence_count IS NOT NULL AND next_idx >= NEW.recurrence_count THEN
    RETURN NEW;
  END IF;

  next_due := public.next_occurrence(NEW.recurrence_freq, NEW.recurrence_interval, NEW.due_at);

  -- Stop if past until
  IF NEW.recurrence_until IS NOT NULL AND next_due > NEW.recurrence_until THEN
    RETURN NEW;
  END IF;

  series := COALESCE(NEW.series_id, NEW.id);

  INSERT INTO public.reminders(
    unit_id, title, notes, due_at, created_by,
    recurrence_freq, recurrence_interval, recurrence_count, recurrence_until,
    series_id, occurrence_index
  ) VALUES (
    NEW.unit_id, NEW.title, NEW.notes, next_due, NEW.created_by,
    NEW.recurrence_freq, NEW.recurrence_interval, NEW.recurrence_count, NEW.recurrence_until,
    series, next_idx
  );

  -- Backfill series_id on the just-completed root if missing
  IF NEW.series_id IS NULL THEN
    UPDATE public.reminders SET series_id = series WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reminders_on_complete ON public.reminders;
CREATE TRIGGER reminders_on_complete
AFTER UPDATE OF completed_at ON public.reminders
FOR EACH ROW EXECUTE FUNCTION public.create_next_reminder_occurrence();

-- 4. Materialize due recurring expenses (called by cron)
CREATE OR REPLACE FUNCTION public.materialize_due_expenses()
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    -- Count existing materialized instances in this series
    SELECT count(*) INTO occ_count FROM public.expenses
      WHERE series_id = t.series_id AND is_template = false;

    -- Respect count limit
    IF t.recurrence_count IS NOT NULL AND occ_count >= t.recurrence_count THEN
      UPDATE public.expenses SET next_occurrence_at = NULL WHERE id = t.id;
      CONTINUE;
    END IF;

    -- Respect until limit
    IF t.recurrence_until IS NOT NULL AND t.next_occurrence_at > t.recurrence_until THEN
      UPDATE public.expenses SET next_occurrence_at = NULL WHERE id = t.id;
      CONTINUE;
    END IF;

    -- Create the materialized expense
    INSERT INTO public.expenses(
      unit_id, description, amount, paid_by, created_by, currency,
      status, created_at, series_id, is_template
    ) VALUES (
      t.unit_id, t.description, t.amount, t.paid_by, t.created_by, t.currency,
      'open', t.next_occurrence_at, t.series_id, false
    ) RETURNING id INTO new_id;

    -- Copy splits from template
    INSERT INTO public.expense_splits(expense_id, unit_id, user_id, percentage, is_template)
    SELECT new_id, unit_id, user_id, percentage, false
    FROM public.expense_splits
    WHERE expense_id = t.id AND is_template = true;

    created_count := created_count + 1;

    -- Advance the next_occurrence_at
    UPDATE public.expenses
    SET next_occurrence_at = public.next_occurrence(t.recurrence_freq, t.recurrence_interval, t.next_occurrence_at)
    WHERE id = t.id;
  END LOOP;

  RETURN created_count;
END;
$$;

-- 5. Soft-delete entire series
CREATE OR REPLACE FUNCTION public.soft_delete_series_expense(_series uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.expenses WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE public.expenses SET deleted_at = now() WHERE series_id = _series AND deleted_at IS NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.soft_delete_series_event(_series uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.events WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE public.events SET deleted_at = now() WHERE series_id = _series AND deleted_at IS NULL;
END; $$;

CREATE OR REPLACE FUNCTION public.soft_delete_series_reminder(_series uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  SELECT unit_id INTO u FROM public.reminders WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE public.reminders SET deleted_at = now() WHERE series_id = _series AND deleted_at IS NULL;
END; $$;

-- 6. pg_cron + pg_net + schedule daily job
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.unschedule('materialize-recurring-expenses')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'materialize-recurring-expenses');

SELECT cron.schedule(
  'materialize-recurring-expenses',
  '5 0 * * *',
  $$SELECT public.materialize_due_expenses();$$
);

-- 7. Indexes
CREATE INDEX IF NOT EXISTS expenses_series_idx ON public.expenses(series_id) WHERE series_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS events_series_idx ON public.events(series_id) WHERE series_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reminders_series_idx ON public.reminders(series_id) WHERE series_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS expenses_template_due_idx ON public.expenses(next_occurrence_at)
  WHERE is_template = true AND next_occurrence_at IS NOT NULL;
