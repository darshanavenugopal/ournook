# Add a "Completed" section to the Lists page

## Goal
On the Lists page, hide checked-off items from their original list cards and surface them inside a single, auto-collapsed **Completed** section at the bottom of the page. Inside that section, group items by list name (list name as a sub-header, completed items underneath) — mirroring the layout of the open lists above.

## Scope
- File touched: `src/routes/_authenticated.app.u.$unitId.lists.tsx` only.
- No DB changes, no new RPCs, no schema changes, no new dependencies.
- Reminders page is **not** in scope (only Lists, per the request).

## UX
- Each list card continues to show only **open** (`checked = false`) items. The "(N open)" count stays accurate.
- Below all the lists, a single full-width `Collapsible` titled **Completed (N)** — closed by default — lists every checked item across the unit, grouped by their parent list.
  - Group header: list icon + list title (same styling as the card headers, slightly smaller).
  - Under each group: the checked items rendered just like the open rows (checkbox shown checked, strikethrough text), with the same un-check / delete affordances so users can restore or remove them.
  - If a list has zero completed items, it is not rendered inside Completed.
- Empty state: when nothing is checked anywhere, the whole Completed section is hidden (no empty disclosure).

## Efficiency (minimum-credit approach)
- **One** new TanStack Query at the page level: `["completed-list-items", unitId]` →
  `select id, list_id, content, checked, created_at, task_id from list_items where unit_id = unitId and checked = true and deleted_at is null`. Grouped client-side by `list_id` against the already-loaded `lists` array.
- Each `ListCard`'s existing items query is filtered client-side to `!checked` — no extra round-trip, just a `.filter` on data already fetched.
- The existing realtime channel on `list_items` already invalidates `["list-items"]`; extend that handler to also invalidate `["completed-list-items", unitId]` so toggling an item moves it between sections live.
- Reuse existing components (`Collapsible`, `Checkbox`, `Button`, `kindIcon`) — no new UI primitives.

## Technical notes
- Use `Collapsible` from `@/components/ui/collapsible` (already in the project) with `defaultOpen={false}`.
- Reuse the existing `toggle()` and `remove()` handlers by extracting them into small helpers shared between `ListCard` and the new `CompletedSection`, or by duplicating the two ~3-line Supabase calls inline (simpler, fewer refactors — preferred).
- Keep the existing un-check behavior so a user can move an item back to its open list from inside Completed.

## Out of scope
- No "Clear all completed" bulk action.
- No persisted user preference for the collapsed state.
- No changes to Reminders, Calendar, or Expenses.
