
-- 1. Calendar feed tokens table (self-only access)
CREATE TABLE IF NOT EXISTS public.calendar_feed_tokens (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.calendar_feed_tokens TO authenticated;
GRANT ALL ON public.calendar_feed_tokens TO service_role;

ALTER TABLE public.calendar_feed_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cft self read" ON public.calendar_feed_tokens;
CREATE POLICY "cft self read" ON public.calendar_feed_tokens
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- Backfill from profiles
INSERT INTO public.calendar_feed_tokens (user_id, token)
SELECT id, calendar_feed_token FROM public.profiles
ON CONFLICT (user_id) DO NOTHING;

-- Auto-create a token for any future profile
CREATE OR REPLACE FUNCTION public.ensure_calendar_feed_token()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.calendar_feed_tokens (user_id) VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_ensure_calendar_token ON public.profiles;
CREATE TRIGGER profiles_ensure_calendar_token
AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.ensure_calendar_feed_token();

-- Update regenerate function to write to the new table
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
  INSERT INTO public.calendar_feed_tokens (user_id, token)
    VALUES (uid, new_token)
    ON CONFLICT (user_id) DO UPDATE SET token = excluded.token;
  RETURN new_token;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.regenerate_calendar_feed_token() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_calendar_feed_token() TO authenticated;

-- Self-read helper (used by the public ICS route via service role; kept available)
CREATE OR REPLACE FUNCTION public.my_calendar_feed_token()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  t uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT token INTO t FROM public.calendar_feed_tokens WHERE user_id = uid;
  IF t IS NULL THEN
    INSERT INTO public.calendar_feed_tokens (user_id) VALUES (uid)
      ON CONFLICT (user_id) DO NOTHING;
    SELECT token INTO t FROM public.calendar_feed_tokens WHERE user_id = uid;
  END IF;
  RETURN t;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.my_calendar_feed_token() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_calendar_feed_token() TO authenticated;

-- Drop the column from profiles now that it lives in its own table
ALTER TABLE public.profiles DROP COLUMN IF EXISTS calendar_feed_token;

-- 2. Remove direct INSERT policy on unit_members; replace with owner-only RPC
DROP POLICY IF EXISTS "um owner insert" ON public.unit_members;

CREATE OR REPLACE FUNCTION public.add_unit_member(_unit_id uuid, _user_id uuid, _role text DEFAULT 'member')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF NOT public.is_unit_owner(_unit_id) THEN
    RAISE EXCEPTION 'Only unit owners can add members';
  END IF;
  IF _role NOT IN ('owner','member') THEN
    RAISE EXCEPTION 'Invalid role';
  END IF;
  INSERT INTO public.unit_members (unit_id, user_id, role)
    VALUES (_unit_id, _user_id, _role)
    ON CONFLICT DO NOTHING;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.add_unit_member(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_unit_member(uuid, uuid, text) TO authenticated;
