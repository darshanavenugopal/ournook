
-- 1. Remove the over-permissive self-insert policy on unit_members.
-- create_unit() and accept_invite_by_token() are SECURITY DEFINER and bypass RLS,
-- so they continue to work without this policy.
DROP POLICY IF EXISTS "um self insert (creator bootstrap)" ON public.unit_members;

-- 2. Tighten unit_invites SELECT: remove the "any authenticated for pending" clause.
-- accept_invite_by_token() is SECURITY DEFINER, so token redemption still works.
DROP POLICY IF EXISTS "invites read by unit, invitee, or any auth for pending" ON public.unit_invites;
CREATE POLICY "invites read by unit or invitee"
ON public.unit_invites
FOR SELECT
TO authenticated
USING (
  is_unit_member(unit_id)
  OR (email IS NOT NULL AND lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
);

-- 3. Add RLS on realtime.messages so only unit members can subscribe to a unit's channels.
-- Convention: channel topic is "unit:<unit_id>" for any unit-scoped realtime channel.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "unit members can receive unit channel messages" ON realtime.messages;
CREATE POLICY "unit members can receive unit channel messages"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  (realtime.topic() LIKE 'unit:%')
  AND public.is_unit_member((substring(realtime.topic() from 6))::uuid)
);
