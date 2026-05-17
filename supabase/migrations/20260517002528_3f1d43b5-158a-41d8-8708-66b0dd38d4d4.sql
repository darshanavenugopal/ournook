
-- Soft delete column for expenses (powers Undo)
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS expenses_unit_active_idx
  ON public.expenses (unit_id) WHERE deleted_at IS NULL;

-- =========================================================
-- create_unit: atomic insert of unit + owner membership
-- =========================================================
CREATE OR REPLACE FUNCTION public.create_unit(_name text)
RETURNS public.units
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  u public.units;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF _name IS NULL OR length(btrim(_name)) = 0 THEN
    RAISE EXCEPTION 'Unit name required';
  END IF;

  INSERT INTO public.units (name, created_by)
  VALUES (btrim(_name), uid)
  RETURNING * INTO u;

  INSERT INTO public.unit_members (unit_id, user_id, role)
  VALUES (u.id, uid, 'owner');

  RETURN u;
END;
$$;

REVOKE ALL ON FUNCTION public.create_unit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_unit(text) TO authenticated;

-- =========================================================
-- accept_invite: atomically join unit + mark invite accepted
-- =========================================================
CREATE OR REPLACE FUNCTION public.accept_invite(_invite_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  my_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  inv public.unit_invites;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO inv FROM public.unit_invites WHERE id = _invite_id;
  IF inv.id IS NULL THEN
    RAISE EXCEPTION 'Invite not found';
  END IF;
  IF inv.status <> 'pending' THEN
    RAISE EXCEPTION 'Invite is not pending';
  END IF;
  IF lower(inv.email) <> my_email THEN
    RAISE EXCEPTION 'Invite is for a different email';
  END IF;

  INSERT INTO public.unit_members (unit_id, user_id, role)
  VALUES (inv.unit_id, uid, 'member')
  ON CONFLICT DO NOTHING;

  UPDATE public.unit_invites SET status = 'accepted' WHERE id = inv.id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_invite(uuid) TO authenticated;

-- =========================================================
-- invite_unit_names: expose unit name to the invitee
-- (units RLS blocks reads for non-members; this is the
--  controlled door for invite cards.)
-- =========================================================
CREATE OR REPLACE FUNCTION public.invite_unit_names()
RETURNS TABLE(invite_id uuid, unit_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.id, u.name
  FROM public.unit_invites i
  JOIN public.units u ON u.id = i.unit_id
  WHERE i.status = 'pending'
    AND lower(i.email) = lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

REVOKE ALL ON FUNCTION public.invite_unit_names() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_unit_names() TO authenticated;

-- =========================================================
-- soft_delete_expense / restore_expense — power Undo
-- =========================================================
CREATE OR REPLACE FUNCTION public.soft_delete_expense(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e_unit uuid;
BEGIN
  SELECT unit_id INTO e_unit FROM public.expenses WHERE id = _id;
  IF e_unit IS NULL THEN RAISE EXCEPTION 'Expense not found'; END IF;
  IF NOT public.is_unit_member(e_unit) THEN
    RAISE EXCEPTION 'Not a member of this unit';
  END IF;
  UPDATE public.expenses SET deleted_at = now() WHERE id = _id;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_expense(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  e_unit uuid;
BEGIN
  SELECT unit_id INTO e_unit FROM public.expenses WHERE id = _id;
  IF e_unit IS NULL THEN RAISE EXCEPTION 'Expense not found'; END IF;
  IF NOT public.is_unit_member(e_unit) THEN
    RAISE EXCEPTION 'Not a member of this unit';
  END IF;
  UPDATE public.expenses SET deleted_at = NULL WHERE id = _id;
END;
$$;

REVOKE ALL ON FUNCTION public.soft_delete_expense(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_expense(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soft_delete_expense(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_expense(uuid) TO authenticated;
