
CREATE OR REPLACE FUNCTION public.validate_reminder_assignee()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.assigned_to IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.unit_members
      WHERE unit_id = NEW.unit_id AND user_id = NEW.assigned_to
    ) THEN
      RAISE EXCEPTION 'Assignee must be a member of this nook'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_reminder_assignee_trigger ON public.reminders;
CREATE TRIGGER validate_reminder_assignee_trigger
BEFORE INSERT OR UPDATE OF assigned_to, unit_id ON public.reminders
FOR EACH ROW EXECUTE FUNCTION public.validate_reminder_assignee();
