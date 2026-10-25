-- Create the next occurrence of a repeating task only once.
-- Unticking a completed repeating task and ticking it again used to add
-- another copy of the next occurrence each time, all on the same date.
CREATE OR REPLACE FUNCTION public.create_next_reminder_occurrence()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  next_due timestamptz;
  next_idx int;
  series uuid;
BEGIN
  IF NEW.completed_at IS NULL OR OLD.completed_at IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.recurrence_freq IS NULL OR NEW.due_at IS NULL THEN RETURN NEW; END IF;

  next_idx := NEW.occurrence_index + 1;

  IF NEW.recurrence_count IS NOT NULL AND next_idx >= NEW.recurrence_count THEN
    RETURN NEW;
  END IF;

  -- Already created (or deleted on purpose) by an earlier completion.
  IF NEW.series_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.reminders
    WHERE series_id = NEW.series_id AND occurrence_index = next_idx
  ) THEN
    RETURN NEW;
  END IF;

  next_due := public.next_occurrence(NEW.recurrence_freq, NEW.recurrence_interval, NEW.due_at);

  IF NEW.recurrence_until IS NOT NULL AND next_due > NEW.recurrence_until THEN
    RETURN NEW;
  END IF;

  series := COALESCE(NEW.series_id, NEW.id);

  INSERT INTO public.reminders(
    unit_id, title, notes, due_at, created_by,
    recurrence_freq, recurrence_interval, recurrence_count, recurrence_until,
    series_id, occurrence_index, assigned_to
  ) VALUES (
    NEW.unit_id, NEW.title, NEW.notes, next_due, NEW.created_by,
    NEW.recurrence_freq, NEW.recurrence_interval, NEW.recurrence_count, NEW.recurrence_until,
    series, next_idx, NEW.assigned_to
  );

  IF NEW.series_id IS NULL THEN
    UPDATE public.reminders SET series_id = series WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$function$;
