-- Make email optional for link-based invites
ALTER TABLE public.unit_invites ALTER COLUMN email DROP NOT NULL;

-- Allow any authenticated user to read a pending invite (needed to redeem by code)
DROP POLICY IF EXISTS "invites read by unit or invitee" ON public.unit_invites;
CREATE POLICY "invites read by unit, invitee, or any auth for pending"
ON public.unit_invites
FOR SELECT
TO authenticated
USING (
  is_unit_member(unit_id)
  OR (email IS NOT NULL AND lower(email) = lower(COALESCE((auth.jwt() ->> 'email'), '')))
  OR status = 'pending'
);

-- Redeem invite by token (invite id) regardless of email
CREATE OR REPLACE FUNCTION public.accept_invite_by_token(_token uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  inv public.unit_invites;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT * INTO inv FROM public.unit_invites WHERE id = _token;
  IF inv.id IS NULL THEN RAISE EXCEPTION 'Invite not found'; END IF;
  IF inv.status <> 'pending' THEN RAISE EXCEPTION 'Invite is no longer valid'; END IF;

  INSERT INTO public.unit_members (unit_id, user_id, role)
  VALUES (inv.unit_id, uid, 'member')
  ON CONFLICT DO NOTHING;

  UPDATE public.unit_invites SET status = 'accepted' WHERE id = inv.id;

  RETURN inv.unit_id;
END;
$$;