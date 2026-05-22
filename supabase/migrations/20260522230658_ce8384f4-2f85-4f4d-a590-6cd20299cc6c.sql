
-- Update reminders in a series at or after a given due_at with a JSON patch of editable fields.
CREATE OR REPLACE FUNCTION public.update_reminders_future(
  _series uuid,
  _from timestamptz,
  _patch jsonb,
  _all boolean DEFAULT false
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    recurrence_until = CASE WHEN _patch ? 'recurrence_until' THEN NULLIF(_patch->>'recurrence_until','')::timestamptz ELSE recurrence_until END
  WHERE series_id = _series
    AND deleted_at IS NULL
    AND completed_at IS NULL
    AND (_all OR due_at >= _from);

  GET DIAGNOSTICS cnt = ROW_COUNT;
  RETURN cnt;
END;
$$;

CREATE OR REPLACE FUNCTION public.soft_delete_reminders_future(_series uuid, _from timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE u uuid; cnt integer;
BEGIN
  SELECT unit_id INTO u FROM public.reminders WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  UPDATE public.reminders SET deleted_at = now()
    WHERE series_id = _series AND deleted_at IS NULL AND due_at >= _from;
  GET DIAGNOSTICS cnt = ROW_COUNT;
  RETURN cnt;
END; $$;

CREATE OR REPLACE FUNCTION public.soft_delete_expenses_future(_series uuid, _from timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE u uuid; cnt integer;
BEGIN
  SELECT unit_id INTO u FROM public.expenses WHERE series_id = _series LIMIT 1;
  IF u IS NULL OR NOT public.is_unit_member(u) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  -- Soft-delete the template + any materialized instances at or after _from
  UPDATE public.expenses SET deleted_at = now()
    WHERE series_id = _series
      AND deleted_at IS NULL
      AND (is_template = true OR created_at >= _from);
  GET DIAGNOSTICS cnt = ROW_COUNT;
  RETURN cnt;
END; $$;
