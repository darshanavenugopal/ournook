
-- 1. Drop existing policies that reference old function/column names
DROP POLICY IF EXISTS "splits rw" ON public.expense_splits;
DROP POLICY IF EXISTS "expenses rw" ON public.expenses;
DROP POLICY IF EXISTS "families delete owner" ON public.families;
DROP POLICY IF EXISTS "families insert any auth" ON public.families;
DROP POLICY IF EXISTS "families read members" ON public.families;
DROP POLICY IF EXISTS "families update owner" ON public.families;
DROP POLICY IF EXISTS "invites insert by owner" ON public.family_invites;
DROP POLICY IF EXISTS "invites read by family or invitee" ON public.family_invites;
DROP POLICY IF EXISTS "invites update by invitee or owner" ON public.family_invites;
DROP POLICY IF EXISTS "fm owner delete" ON public.family_members;
DROP POLICY IF EXISTS "fm owner insert" ON public.family_members;
DROP POLICY IF EXISTS "fm read members" ON public.family_members;
DROP POLICY IF EXISTS "fm self insert (creator bootstrap)" ON public.family_members;
DROP POLICY IF EXISTS "list_items rw" ON public.list_items;
DROP POLICY IF EXISTS "lists rw" ON public.lists;
DROP POLICY IF EXISTS "profile family read" ON public.profiles;
DROP POLICY IF EXISTS "reminders rw" ON public.reminders;

-- 2. Drop old helper functions
DROP FUNCTION IF EXISTS public.is_family_member(uuid);
DROP FUNCTION IF EXISTS public.is_family_owner(uuid);

-- 3. Rename tables
ALTER TABLE public.families RENAME TO units;
ALTER TABLE public.family_members RENAME TO unit_members;
ALTER TABLE public.family_invites RENAME TO unit_invites;

-- 4. Rename family_id columns to unit_id
ALTER TABLE public.unit_members RENAME COLUMN family_id TO unit_id;
ALTER TABLE public.unit_invites RENAME COLUMN family_id TO unit_id;
ALTER TABLE public.expenses RENAME COLUMN family_id TO unit_id;
ALTER TABLE public.expense_splits RENAME COLUMN family_id TO unit_id;
ALTER TABLE public.lists RENAME COLUMN family_id TO unit_id;
ALTER TABLE public.list_items RENAME COLUMN family_id TO unit_id;
ALTER TABLE public.reminders RENAME COLUMN family_id TO unit_id;

-- 5. Rename the role enum
ALTER TYPE public.family_role RENAME TO unit_role;

-- 6. Recreate helper functions under new names
CREATE OR REPLACE FUNCTION public.is_unit_member(_unit_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select exists (
    select 1 from public.unit_members
    where unit_id = _unit_id and user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_unit_owner(_unit_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  select exists (
    select 1 from public.unit_members
    where unit_id = _unit_id and user_id = auth.uid() and role = 'owner'
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_unit_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_unit_owner(uuid) TO authenticated;

-- 7. Recreate RLS policies (scoped to authenticated)

-- units
CREATE POLICY "units read members" ON public.units
  FOR SELECT TO authenticated USING (public.is_unit_member(id));
CREATE POLICY "units insert any auth" ON public.units
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "units update owner" ON public.units
  FOR UPDATE TO authenticated USING (public.is_unit_owner(id));
CREATE POLICY "units delete owner" ON public.units
  FOR DELETE TO authenticated USING (public.is_unit_owner(id));

-- unit_members
CREATE POLICY "um read members" ON public.unit_members
  FOR SELECT TO authenticated USING (public.is_unit_member(unit_id));
CREATE POLICY "um owner insert" ON public.unit_members
  FOR INSERT TO authenticated WITH CHECK (public.is_unit_owner(unit_id));
CREATE POLICY "um self insert (creator bootstrap)" ON public.unit_members
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "um owner delete" ON public.unit_members
  FOR DELETE TO authenticated USING (public.is_unit_owner(unit_id));

-- unit_invites
CREATE POLICY "invites read by unit or invitee" ON public.unit_invites
  FOR SELECT TO authenticated USING (
    public.is_unit_member(unit_id)
    OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
CREATE POLICY "invites insert by owner" ON public.unit_invites
  FOR INSERT TO authenticated WITH CHECK (
    public.is_unit_owner(unit_id) AND invited_by = auth.uid()
  );
CREATE POLICY "invites update by invitee or owner" ON public.unit_invites
  FOR UPDATE TO authenticated USING (
    public.is_unit_owner(unit_id)
    OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

-- lists
CREATE POLICY "lists rw" ON public.lists
  FOR ALL TO authenticated
  USING (public.is_unit_member(unit_id))
  WITH CHECK (public.is_unit_member(unit_id));

-- list_items
CREATE POLICY "list_items rw" ON public.list_items
  FOR ALL TO authenticated
  USING (public.is_unit_member(unit_id))
  WITH CHECK (public.is_unit_member(unit_id));

-- expenses
CREATE POLICY "expenses rw" ON public.expenses
  FOR ALL TO authenticated
  USING (public.is_unit_member(unit_id))
  WITH CHECK (public.is_unit_member(unit_id));

-- expense_splits
CREATE POLICY "splits rw" ON public.expense_splits
  FOR ALL TO authenticated
  USING (public.is_unit_member(unit_id))
  WITH CHECK (public.is_unit_member(unit_id));

-- reminders
CREATE POLICY "reminders rw" ON public.reminders
  FOR ALL TO authenticated
  USING (public.is_unit_member(unit_id))
  WITH CHECK (public.is_unit_member(unit_id));

-- profiles (recreate the cross-member read)
CREATE POLICY "profile unit read" ON public.profiles
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.unit_members um1
      JOIN public.unit_members um2 ON um1.unit_id = um2.unit_id
      WHERE um1.user_id = auth.uid() AND um2.user_id = profiles.id
    )
  );
