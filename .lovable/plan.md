# Implementation plan — fixes + architecture review

Scope: ship items 1–8 from the audit, replace #9 with an **Undo** affordance (keep delete visible for everyone), and add one architecture pass to catch anything else.

## Migration A — atomic RPCs

One migration, three SECURITY DEFINER functions (each revokes execute from `anon`):

1. `create_unit(_name text) returns units` — inserts the `units` row and the owner `unit_members` row in a single transaction. Uses `auth.uid()` server-side, so RLS race is impossible.
2. `accept_invite(_invite_id uuid) returns void` — verifies the invite is `pending` and its email matches `auth.jwt()->>'email'`, inserts membership, marks invite `accepted`. Atomic.
3. `invite_unit_names() returns table(invite_id uuid, unit_name text)` — bypasses the `units` SELECT policy so invitees can see the real unit name in the picker.

Plus a tiny helper `restore_expense(_id uuid)` so the Undo toast can revive a deleted expense within ~10s without granting wider permissions. (Implemented as a soft-delete column.)

## Migration B — soft delete for expenses (powers Undo)

- Add `deleted_at timestamptz null` to `expenses`.
- Update existing reads to filter `deleted_at is null`.
- Replace the hard `DELETE` with `UPDATE expenses SET deleted_at = now()`.
- `restore_expense(_id uuid)` sets `deleted_at = null` (member-scoped via `is_unit_member`).
- Background hard-delete left to a future job; not required for MVP.

(Lists and reminders keep hard delete; an "Undo" toast in the UI re-inserts the row from the in-memory snapshot. Cleaner than soft-delete columns everywhere.)

## Frontend pass (one PR)

| File | Change |
|---|---|
| `_authenticated.app.index.tsx` | Replace 2-step create with `rpc("create_unit")`; replace 2-step accept with `rpc("accept_invite")`; merge `invite_unit_names()` into the invites query so cards show real names; swap `useUser` for shared `useSessionUser` hook |
| `_authenticated.app.u.$unitId.expenses.tsx` | Delete → soft delete + **Undo** toast (sonner `toast(... , { action: { label: "Undo", onClick: restore } })`); filter `deleted_at is null` |
| `_authenticated.app.u.$unitId.lists.tsx` | Delete list / item → snapshot row, hard delete, show Undo toast that re-inserts on click |
| `_authenticated.app.u.$unitId.reminders.tsx` | Same Undo pattern for reminders |
| `_authenticated.app.u.$unitId.members.tsx` | Same Undo pattern for member removal; use `useSessionUser` |
| `login.tsx` | Add `validateSearch` (`{ redirect?: string }`); honor `search.redirect` after sign-in; change `emailRedirectTo` to `${origin}/`; add "Forgot password?" link |
| `_authenticated.tsx` | Drop the `as never` cast on `search` (now properly typed) |
| `reset-password.tsx` (new) | Public route, reads `type=recovery` from URL hash, calls `supabase.auth.updateUser({ password })`, then redirects to `/app` |
| `__root.tsx` | `AuthSync` only invalidates on `SIGNED_IN` / `SIGNED_OUT` / `USER_UPDATED` (not on every `TOKEN_REFRESHED`) |
| `src/hooks/use-session-user.ts` (new) | Subscribes to `onAuthStateChange`, returns `{ user, ready }` |

## Architecture review — user journeys traced end-to-end

I walked through each path; no further bugs beyond what's covered above:

- **First-time sign-up → confirm email → land in app**: with `emailRedirectTo: /`, the landing page's `beforeLoad` runs after the URL hash is processed, then forwards to `/app`. Race fixed.
- **Sign-in → deep link**: `_authenticated` already passes `redirect=...`; login now consumes it. Fixed.
- **Create unit → land in lists tab**: single RPC, `unit_members` invariant maintained. The unit index route already redirects to `/lists`.
- **Invite by email → other person signs up → sees real unit name → accepts**: RPC `invite_unit_names` gives the name; `accept_invite` is atomic.
- **Add expense → see balance update → settle / undo delete**: balances filter `status != 'settled' AND deleted_at IS NULL`. Undo restores within toast lifetime.
- **Realtime lists**: publication already includes `lists` + `list_items`; no change needed.
- **Reminder .ics export**: already correct (UTC formatting, escapes).
- **Sign out**: `onAuthStateChange("SIGNED_OUT")` invalidates router → landing renders correctly.
- **Token refresh in background**: no longer triggers full app refetch.
- **Forgot password → email → `/reset-password` → sign in**: new route handles recovery hash; public so it isn't gated.
- **404 / error boundaries**: already wired at root.
- **RLS sanity**: every table has policies scoped via `is_unit_member` / `is_unit_owner`; FKs cascade; the two RPCs are the only paths that need SECURITY DEFINER, and both check `auth.uid()` / `auth.jwt()`.

Nothing else flagged. Ready to ship.

## Effort

- 1 migration call (RPCs + soft-delete column).
- ~9 file edits, 1 new hook, 1 new route. No new dependencies.
