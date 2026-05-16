# MVP: Family-Scoped Couple App

Build the PRD's Must-Have trio scoped to a "Family" group (generalized from the PRD's 2-person couple, but the ledger math and shared-list semantics stay verbatim). Auth = Supabase email/password. Data isolation = RLS keyed on `family_id`.

## Scope (this build)

In scope (PRD Must-Have, family-scoped):
1. **Auth**: Supabase email/password sign up + sign in + sign out.
2. **Families**: Create a family, invite members by email, accept invite, list "my families", switch active family.
3. **Shared Lists** (real-time, Living Lists): create lists, add/check/delete items, live sync across family members.
4. **Expense Ledger** (per PRD schema): add expense with split %, see running balance per member, settle.
5. **Reminders/Events** (lightweight calendar surrogate for MVP — bidirectional Google/Apple sync is deferred; PRD allows phasing).

Out of scope (deferred, will flag in UI as "coming soon"):
- Bidirectional Google/Apple calendar sync (OAuth + provider APIs — separate build).
- Curated media lists with rich metadata.
- Shared asset repo.
- Won't-Have items (AI notes, presence) — not built.

## Data model (Supabase)

Separate tables per use case, all scoped by `family_id`, RLS enforced via `is_family_member(family_id)` security-definer function.

```text
families(id, name, created_by, created_at)
family_members(id, family_id, user_id, role[owner|member], joined_at, UNIQUE(family_id,user_id))
family_invites(id, family_id, email, invited_by, status[pending|accepted|revoked], created_at)

lists(id, family_id, title, created_by, created_at)
list_items(id, list_id, family_id, content, checked, created_by, created_at)

expenses(id, family_id, created_by, amount, description, paid_by, status[open|settled], created_at)
expense_splits(id, expense_id, family_id, user_id, percentage)   -- ΔB = E × P/100

reminders(id, family_id, title, notes, due_at, created_by, created_at)

profiles(id [=auth.uid()], email, display_name)  -- auto-created via trigger
```

RLS pattern: `USING (public.is_family_member(family_id))` on every table. `is_family_member` is `SECURITY DEFINER` returning bool — avoids recursion.

Invite flow: invite stores email; on signup/login, a server fn matches `auth.email() → pending invites` and lets the user accept (creates `family_members` row).

## App structure (TanStack Start)

```text
src/routes/
  index.tsx                          marketing/landing → CTA to /login
  login.tsx                          email/password sign in + sign up tab
  _authenticated.tsx                 beforeLoad gate → /login if no session
  _authenticated/index.tsx           family picker (list my families, create new)
  _authenticated/f.$familyId.tsx     family layout: tabs Lists / Expenses / Reminders / Members
  _authenticated/f.$familyId.index.tsx        → redirect to lists
  _authenticated/f.$familyId.lists.tsx
  _authenticated/f.$familyId.lists.$listId.tsx
  _authenticated/f.$familyId.expenses.tsx
  _authenticated/f.$familyId.reminders.tsx
  _authenticated/f.$familyId.members.tsx
src/lib/
  families.functions.ts              createFamily, myFamilies, inviteMember, acceptInvite, listMembers
  lists.functions.ts                 CRUD + realtime channel helpers
  expenses.functions.ts              addExpense (+ splits), listExpenses, balances, settle
  reminders.functions.ts             CRUD
```

Realtime: Supabase Postgres Changes channel per `family_id` on `list_items` for Living Lists. Expenses/reminders refetch on focus (good enough for MVP).

## Auth & security

- Supabase email/password only (Google/Apple deferred).
- `profiles` row auto-created on signup via DB trigger.
- All `createServerFn` writes use `requireSupabaseAuth`; server fn re-checks family membership before any write, RLS is the backstop.
- No service-role usage in user-facing flows.

## UI

- shadcn components already present. Clean two-pane mobile-first layout.
- Family switcher in header.
- Lists: checkbox rows, optimistic add, realtime updates.
- Expenses: form (amount, description, paid_by, split % per member with auto-equalize button), balance summary card showing each member's net.
- Reminders: simple list sorted by due date with "+ add" form.

## Non-goals to flag to the user

- Google/Apple calendar sync is the PRD's Must-Have #1; this MVP ships an in-app reminders surrogate so the loop is testable end-to-end. Real bidirectional sync needs Google OAuth + Apple CalDAV and is a follow-up build (~separate sizable chunk). Confirm OK before I start, or say "include calendar sync now" and I'll scope that in.
- PRD says "2 users per couple"; you asked for N-member families. I'm generalizing — split percentages support arbitrary member counts (still summing to 100), keeping the ΔB = E × P/100 formula intact.

## Execution order

1. Enable Lovable Cloud (Supabase).
2. Migration: enum, tables, `is_family_member`, RLS, profile trigger.
3. Auth pages + `_authenticated` gate + auth state listener in `__root`.
4. Family picker + create + invite/accept.
5. Lists (with realtime).
6. Expenses (with balances).
7. Reminders.
8. Polish + smoke test.
