ALTER TABLE public.reminders
  ADD COLUMN assigned_to uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.update_reminders_future(_series uuid, _from timestamp with time zone, _patch jsonb, _all boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  u uuid;
  cnt integer;
BEGIN
  SELECT unit_id INTO u FROM public.reminders WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;

  UPDATE public.reminders SET
    title = COALESCE(_patch->>'title', title),
    notes = COALESCE(_patch->>'notes', notes),
    recurrence_freq = COALESCE(_patch->>'recurrence_freq', recurrence_freq),
    recurrence_interval = COALESCE((_patch->>'recurrence_interval')::int, recurrence_interval),
    recurrence_count = CASE WHEN _patch ? 'recurrence_count' THEN NULLIF(_patch->>'recurrence_count','')::int ELSE recurrence_count END,
    recurrence_until = CASE WHEN _patch ? 'recurrence_until' THEN NULLIF(_patch->>'recurrence_until','')::timestamptz ELSE recurrence_until END,
    assigned_to = CASE WHEN _patch ? 'assigned_to' THEN NULLIF(_patch->>'assigned_to','')::uuid ELSE assigned_to END
  WHERE series_id = _series
    AND deleted_at IS NULL
    AND completed_at IS NULL
    AND (_all OR due_at >= _from);

  GET DIAGNOSTICS cnt = ROW_COUNT;
  RETURN cnt;
END;
$function$;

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