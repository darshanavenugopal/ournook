## Diagnosis

The invite flow is wired correctly:

- `src/routes/_authenticated.app.u.$unitId.members.tsx` renders an **Invite** button (top-right of the Members section) when the current user has `role = 'owner'` for the unit.
- DB check confirms units created via `create_unit` correctly insert the creator into `unit_members` with `role = 'owner'`. The signed-in test account is an owner of "DarshAni".
- RLS on `unit_invites` only allows owners to insert, which matches the UI gate.

So the button exists and works — it's just **buried inside the Members tab**, and the tab bar isn't drawing attention to it. Likely the user navigated into a unit and didn't click "Members".

A secondary issue makes this worse: `/app/u/$unitId` has **no index route**. Landing on the unit URL renders an empty `<Outlet />` body under the tabs, so there's no visible call-to-action prompting the user toward Members.

## Plan

1. **Add a default redirect for `/app/u/$unitId`** → `/app/u/$unitId/lists` so the unit page never lands blank.
   - New file: `src/routes/_authenticated.app.u.$unitId.index.tsx` with a `beforeLoad` that throws `redirect({ to: "/app/u/$unitId/lists", params: { unitId } })`.

2. **Promote the invite action into the unit header** (always visible, not hidden inside a tab).
   - In `_authenticated.app.u.$unitId.tsx`, add a small **"Invite"** button next to the unit name in the header.
   - Visible only when the current user is an owner (fetch membership role alongside the unit query).
   - Clicking it opens the same invite dialog as the Members tab — extract the existing dialog into a small shared component `src/components/invite-member-dialog.tsx` so both call sites share one source of truth.

3. **Rename the tab** from "Members" to "Members" (keep label) but add a subtle "+ invite partner" hint as empty-state copy on the Members page when the unit only has one member — so a brand-new owner immediately sees the next step.

4. **No DB or RLS changes.** Existing `create_unit` RPC and owner-only invite policy stay as-is.

## Verification

- Sign in as the unit owner → land on `/app/u/<id>` → automatically redirected to `/lists`. The header now shows an **Invite** button at all times.
- Click Invite from header → dialog opens, sending an invite writes to `unit_invites` (status `pending`).
- Sign in as a non-owner member → header **Invite** button is hidden; Members tab also hides its Invite button (unchanged behavior).
- Members tab with a single member shows the "Invite your partner" empty-state hint.

## Out of scope

- Allowing non-owner members to invite (current product decision is owner-only; flag if you want this changed).
- Email delivery of invites — invitees still see the invite on next sign-in via the unit picker.
