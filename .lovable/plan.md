
## Goal

When a new user signs up with an email that has one or more pending unit invites, they should land directly inside those units — no "Accept" click required.

## Findings

1. **RLS gating (test 1) is already correct.** Every shared-data table (`lists`, `list_items`, `reminders`, `events`, `expenses`, `expense_splits`) uses `USING (is_unit_member(unit_id))` and the `units` / `unit_members` tables follow the same pattern. Non-members get zero rows back and cannot insert. No change needed.

2. **Auto-join on signup (test 2) is missing.** Today:
   - `handle_new_user` trigger only inserts into `profiles`.
   - Invites sit in `unit_invites` with `status='pending'` until the invitee clicks Accept.
   - The unit picker shows pending invites, but the user has to act on them.

## Fix (one migration, no frontend changes)

Extend `public.handle_new_user()` so that, in addition to inserting the profile, it accepts every pending invite matching the new user's email atomically:

```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 1. Profile row
  INSERT INTO public.profiles (id, email, display_name)
  VALUES (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1))
  )
  ON CONFLICT (id) DO NOTHING;

  -- 2. Auto-join every pending invite for this email
  INSERT INTO public.unit_members (unit_id, user_id, role)
  SELECT i.unit_id, new.id, 'member'
  FROM public.unit_invites i
  WHERE i.status = 'pending'
    AND lower(i.email) = lower(new.email)
  ON CONFLICT DO NOTHING;

  UPDATE public.unit_invites
  SET status = 'accepted'
  WHERE status = 'pending'
    AND lower(email) = lower(new.email);

  RETURN new;
END;
$$;
```

Trigger on `auth.users` already invokes this function — no need to recreate it.

### Notes
- Idempotent: `ON CONFLICT DO NOTHING` covers the (unlikely) race where a user is invited twice.
- Email matching is case-insensitive (`lower()`), same convention used everywhere else in the codebase.
- The existing manual `accept_invite` RPC stays — it covers the case of an **existing** user who gets invited later. They still see the pending invite in the unit picker and click Accept.
- No frontend changes. The unit picker will simply show no pending invites for newly-signed-up users because they're already members.

## Out of scope

- Auto-accepting invites on each sign-in for pre-existing accounts (current manual flow is fine and avoids surprising users).
- Email notifications to invitees (separate feature).

## Verification after migration

1. Owner of unit A invites `new@example.com` → row appears in `unit_invites` (pending).
2. `new@example.com` signs up → user lands on `/app`, sees unit A in their list (no "Pending invites" section), invite row flipped to `accepted`.
3. Non-member of unit B tries to read its events via direct Supabase call → returns zero rows (RLS).
