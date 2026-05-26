## Prevent duplicate submits on save buttons

The user describes a classic double-click duplicate-insert. The simplest, most efficient fix that solves 99% of real-world cases is a **client-side in-flight guard**: a `saving` boolean that disables the submit button and short-circuits the handler while a request is in progress. No schema changes, no migration, no UUIDs to plumb through.

`EditExpenseDialog` already does this (`saving` state + `disabled={saving}`). `AddExpenseDialog` and the other create dialogs do not — that's where the bug lives.

### Approach

Apply the same `saving` pattern uniformly to every create/save handler:

1. `const [saving, setSaving] = useState(false)`
2. At the top of `submit`: `if (saving) return; setSaving(true);`
3. Wrap the body in `try / finally { setSaving(false) }` so errors don't lock the button forever
4. `<Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Add expense"}</Button>`

### Files to update

- `src/routes/_authenticated.app.u.$unitId.expenses.tsx` — `AddExpenseDialog.submit`
- `src/routes/_authenticated.app.u.$unitId.lists.tsx` — list/item create handlers
- `src/routes/_authenticated.app.u.$unitId.reminders.tsx` — reminder create
- `src/routes/_authenticated.app.u.$unitId.calendar.tsx` — event create
- `src/routes/_authenticated.app.index.tsx` — create nook / join nook
- `src/routes/_authenticated.app.u.$unitId.settings.tsx` — save settings
- `src/components/invite-member-dialog.tsx` — send invite

No DB changes. No new dependencies. Each file gets ~4 lines added.

### Why not a DB idempotency key?

True idempotency (client-generated UUID + unique constraint) is more robust but requires: a migration on every insert-target table, a new column, a unique index, a `gateway_event_id` plumbed through every dialog, and error-code handling for `23505`. For a 2-person couple app where the only failure mode is an impatient double-tap on the same device, the in-flight guard is equivalent in outcome and dramatically simpler.

If you'd prefer the full idempotency-key approach anyway (e.g. to also defend against retries across network blips), say so and I'll plan that instead — it's a bigger change touching `expenses`, `expense_splits`, `events`, `reminders`, `lists`, `list_items`.

### Out of scope

- Network-level retry idempotency (mobile reconnect storms) — not observed
- Optimistic UI updates — separate concern
