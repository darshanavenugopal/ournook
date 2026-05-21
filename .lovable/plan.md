## What's happening

Looking at the DB, `unit_members` has a `UNIQUE (unit_id, user_id)` constraint and currently has zero duplicate rows. So the "unit appears twice" isn't a duplicate membership — it's the **Pending invitations** section.

When the same person is invited twice to the same unit (two separate `unit_invites` rows for the same `unit_id`/email), the home page renders one card per invite row, so the user sees two identical "You're invited to **a unit**" cards (matches the earlier screenshot).

## Fix

Dedupe pending invitations by `unit_id` in `src/routes/_authenticated.app.index.tsx`. Keep the most recent invite per unit, drop the rest from the UI. Accepting that one is enough — the older duplicate invite stays pending in the DB but is no longer surfaced (and once they're a member of the unit, the existing `joinedUnitIds` filter hides it on next render anyway).

Belt-and-braces, also dedupe the `units` list by `id` so any future source of dup rows (e.g. RLS join quirks) can't double-render a unit card either.

## Files to touch

- `src/routes/_authenticated.app.index.tsx`
  - In the `my-invites` query, after the existing `joinedUnitIds` filter, collapse to one invite per `unit_id` (keep the latest by `created_at`).
  - In the `my-units` query, dedupe the mapped result by `unit.id` before returning.

No schema or RLS changes.
