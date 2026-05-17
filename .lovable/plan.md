
# Redesign Plan: Unit-gated Flow + 4 Tabs

## Guiding principles

- Reuse what works (auth, unit creation, invites, RLS, atomic RPCs). Don't rebuild backend.
- Frontend redesign + targeted schema additions. No data migration risk.
- One credit-efficient pass: schema migration → frontend rewrite → wire Google Calendar push last.

---

## Feature 1 — Sign-in / Account (no change)
Email/password + Google (already wired). Reset password flow already exists. **Skip.**

## Feature 2 — Unit creation + invite (mostly done)
Already atomic via `create_unit` / `accept_invite` RPCs. The only UX fix: after creating a unit, force the user into the **invite member** step before showing tabs (so the "unit + member(s)" precondition for Feature 3 is met by guidance, not enforcement — single-person units stay legal but the flow nudges).

**Changes:**
- New step in `_authenticated.app.index.tsx`: after `create_unit`, open an "Invite your partner" modal (email input → insert into `unit_invites`) before navigating into the unit.
- Existing invite-by-email logic on the Members tab stays as the ongoing entry point.

## Feature 3 — Gated tab shell
Tabs (`Lists`, `Calendar`, `Tasks`, `Expenses`, `Members`) are already gated by `_authenticated.app.u.$unitId.tsx` (you can't reach them without selecting a unit). **Only rename** the existing `Reminders` tab to `Tasks` and add `Calendar`.

New tab order: **Lists · Calendar · Tasks · Expenses · Members**

## Feature 4A — Lists (with types + undo)

**Schema additions** (`lists` table):
- `kind text not null default 'todo'` (free-form: `todo`, `watchlist`, `shopping`, custom)
- `deleted_at timestamptz` (soft delete for undo)

**Schema additions** (`list_items`):
- `deleted_at timestamptz`
- `task_id uuid` (nullable; populated when user clicks "Convert to task")

**RPCs:** `soft_delete_list`, `restore_list`, `soft_delete_list_item`, `restore_list_item`, `rename_list`. All `SECURITY DEFINER`, member-scoped.

**UI:**
- "New list" dialog → pick a kind (preset chips: Todo, Watchlist, Shopping + "Custom…")
- List card shows kind icon + title
- Rename inline, delete with `sonner` undo toast (5s window)
- Item delete also has undo
- On a Todo-list item, show "Convert to task" button (Feature 4C interaction)

## Feature 4B — Calendar (in-app + one-way Google push)

**Schema:** new table `events`
- `unit_id, created_by, title, description, location_text, location_place_id, location_lat, location_lng, starts_at timestamptz, ends_at timestamptz, all_day bool, google_event_id text, google_calendar_id text, deleted_at`
- RLS: `is_unit_member(unit_id)` for ALL

**Views:**
- Use `react-big-calendar` (lightweight, Day/Week/Month built-in) — `bun add react-big-calendar date-fns`
- Toggle: `List ⇄ Calendar`. List view groups by date, sortable asc/desc.
- Form fields: title, description, location, start, end. Location uses Google Places Autocomplete.

**Google Places:** requires `VITE_GOOGLE_MAPS_API_KEY` (publishable, restricted by HTTP referrer). Will request via `add_secret`. Use `@react-google-maps/api` Autocomplete widget; store `place_id`, formatted address, lat/lng.

**One-way Google Calendar push:**
- Per-user OAuth (each member connects their own Google), not the workspace connector (which would push to *your* calendar only).
- New table `google_oauth_tokens (user_id, refresh_token, access_token, expires_at)`.
- New routes: `src/routes/api/public/google/oauth-callback.ts` + a "Connect Google Calendar" button in Members → Settings.
- On event create/update/delete → server function `pushEventToGoogle({ eventId })` iterates each connected member and POSTs to Google Calendar API (insert/patch/delete using stored `google_event_id`).
- If user not connected: silently skip (event lives in-app only for them).
- **Defer to phase 2** if you want — flag in implementation order below.

## Feature 4C — Tasks (= reminders, rename)

**Schema:** rename concept, reuse `reminders` table. Add:
- `completed_at timestamptz`
- `list_item_id uuid` (back-reference for items promoted from a Todo list)
- `deleted_at timestamptz`

`due_at` semantics: if user picks a date only (no time) → default `08:00` local → store as UTC.

**UI:**
- Tab shows: Open tasks (sorted by due_at nulls last), Completed (collapsible)
- Checkbox to complete, sonner undo on delete
- "Convert to task" from a Todo list item: opens task creation prefilled with item content; on save sets `list_items.task_id` and `reminders.list_item_id`. Checking off the task also checks the list item (and vice versa).

## Feature 4D — Expenses (currency)

**Schema additions:**
- `units.default_currency text not null default 'INR'`
- `expenses.currency text not null default 'INR'`

**UI:**
- Unit creation form: pick default currency (dropdown: INR, USD, EUR, GBP, AED, SGD, +search)
- Members tab → owner can edit default currency
- New expense form: currency defaults to unit default, dropdown to override per expense
- Display: show currency symbol/code next to amount; ledger math stays per-currency (no FX conversion in MVP — show separate balances per currency if multiple are used)

---

## Implementation order (single PR, ordered for safety)

```text
1. Migration A — schema additions only
   - lists.kind, lists.deleted_at
   - list_items.deleted_at, list_items.task_id
   - reminders.completed_at, reminders.list_item_id, reminders.deleted_at
   - units.default_currency, expenses.currency
   - new table: events (+ RLS)
   - new table: google_oauth_tokens (+ RLS: user_id = auth.uid())
   - new RPCs: soft_delete/restore for lists, list_items, reminders, events; rename_list; convert_list_item_to_task

2. Install deps
   - bun add react-big-calendar date-fns @react-google-maps/api

3. Frontend rewrite (one tab at a time, each in its own commit-sized edit):
   a. _authenticated.app.index.tsx — currency picker in create-unit dialog, post-create invite modal
   b. _authenticated.app.u.$unitId.tsx — add Calendar tab, rename Reminders → Tasks
   c. lists.tsx — list types, soft delete/undo, rename, "convert to task" button on todo items
   d. NEW: _authenticated.app.u.$unitId.calendar.tsx — list ⇄ calendar toggle, event form with Google Places
   e. _authenticated.app.u.$unitId.reminders.tsx → rename file to .tasks.tsx, add completion, list-item linkage
   f. _authenticated.app.u.$unitId.expenses.tsx — currency dropdown, per-currency balance display
   g. members.tsx — edit default currency (owner only), "Connect Google Calendar" button

4. Secret request: VITE_GOOGLE_MAPS_API_KEY (Places API enabled, HTTP referrer restricted)

5. Google Calendar push (deferable phase 2):
   - OAuth callback route
   - googleSync.functions.ts server function
   - Trigger on event mutations
   - Requires: GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_SECRET secrets, plus Google Cloud project with Calendar API enabled and OAuth consent screen set up by you
```

---

## What gets thrown away

Nothing structural. Existing tables (`units`, `unit_members`, `unit_invites`, `expenses`, `expense_splits`, `lists`, `list_items`, `reminders`, `profiles`) all survive with additive columns. Existing RPCs (`create_unit`, `accept_invite`, `is_unit_member`) are reused.

## Open questions you can answer in-line after approval

- **Currencies shown in dropdown** — full ISO list or curated top 20?
- **Google Calendar push: ship in phase 1 or phase 2?** Phase 2 keeps this PR shippable today; phase 1 adds ~1 day of OAuth plumbing + requires you to set up a Google Cloud OAuth client.
- **Event reminders (e.g. "remind me 15 min before")** — in scope or future?

Approve and I'll execute steps 1–4 in one pass (~one credit batch) and queue step 5 separately if you want it.
