
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS calendar_feed_token uuid NOT NULL DEFAULT gen_random_uuid();

UPDATE public.profiles SET calendar_feed_token = gen_random_uuid() WHERE calendar_feed_token IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_calendar_feed_token_key
  ON public.profiles (calendar_feed_token);

CREATE OR REPLACE FUNCTION public.regenerate_calendar_feed_token()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  new_token uuid := gen_random_uuid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  UPDATE public.profiles SET calendar_feed_token = new_token WHERE id = uid;
  RETURN new_token;
END;
$$;

GRANT EXECUTE ON FUNCTION public.regenerate_calendar_feed_token() TO authenticated;
