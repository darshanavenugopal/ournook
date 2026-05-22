## Goal

When a user edits or deletes a recurring item, prompt them to choose the scope:
1. **Only this** — one occurrence
2. **This and future** — current occurrence + everything after
3. **Entire series** — all occurrences past and future

Applies to expenses, calendar events, and tasks/reminders.

## UX

A reusable `<RecurrenceScopeDialog />` component:
- Shown automatically when the user clicks Edit or Delete on an item whose `series_id` is not null.
- Three radio options; default = "Only this".
- For non-recurring items, the dialog is skipped and edit/delete runs as today.

Edit dialogs (existing add forms reused for editing) gain an "edit mode" prop that pre-fills fields. After save, the chosen scope drives which rows are updated.

## Per-entity semantics

### Reminders (real rows per occurrence, trigger generates next)
- **Only this** — update only the clicked row.
- **This and future** — update the clicked row + every non-completed, non-deleted row in `series_id` whose `due_at >= clicked.due_at`. Also update the recurrence rule fields on those rows so the trigger keeps the new cadence.
- **Entire series** — same as above without the `due_at >=` filter.
- Delete uses the same scoping: soft-delete just one, just future ones, or use existing `soft_delete_series_reminder` for all.

### Expenses (template row + materialized instances)
- **Only this** — update one materialized expense row (description/amount/splits).
- **This and future** — update the template row (description/amount/recurrence rule/splits). Past materialized rows are untouched; the cron uses the new template going forward.
- **Entire series** — update template AND all non-settled materialized rows in the series.
- Delete: only this → `soft_delete_expense`; future → soft-delete template + all materialized rows with `created_at >= clicked.created_at`; all → existing `soft_delete_series_expense`.

### Events (virtual occurrences from one template row)
A series is represented by one row. To split it we create up to two more rows:
- **Only this** — truncate the original template so it ends before the clicked occurrence; insert one standalone override row for the clicked occurrence (no recurrence); insert a new template starting from the next occurrence with the original rule + remaining count/until. All three share the original `series_id`.
- **This and future** — truncate the original template so it ends before the clicked occurrence; insert a new template starting from the clicked occurrence with edited values + adjusted count/until. Same `series_id`.
- **Entire series** — update the single template row.
- Delete uses the same split logic: "only this" truncates + adds a tail; "future" just truncates; "all" uses `soft_delete_series_event`.

"Truncate" means setting `recurrence_until` to one millisecond before the clicked occurrence, or reducing `recurrence_count` to the clicked occurrence's index, whichever the original rule used.

## Database changes

Three new SECURITY DEFINER RPCs (member-scoped via `is_unit_member`):

```text
update_reminders_future(_series uuid, _from timestamptz, _patch jsonb)
soft_delete_reminders_future(_series uuid, _from timestamptz)
soft_delete_expenses_future(_series uuid, _from timestamptz)
```

The "future events split" logic is implemented client-side (the calendar route already builds the new template payloads via Supabase inserts/updates), so no event-specific RPC is needed.

No schema changes (the `series_id` / `is_template` / recurrence columns added earlier are sufficient).

## Frontend changes

- **New**: `src/components/recurrence-scope-dialog.tsx` — controlled radio dialog returning `"this" | "future" | "all"`.
- **New helpers in `src/lib/recurrence.ts`**:
  - `truncateRule(rule, occurrenceIndex)` → returns updated `{ count, until }` for the truncated original.
  - `tailRule(rule, occurrenceIndex)` → returns `{ count, until }` for the new tail template.
- **Edit support** in the three add-item dialogs (`expenses.tsx`, `reminders.tsx`, `calendar.tsx`): accept an `editing` prop + occurrence context, pre-fill state, branch save logic by chosen scope.
- **List/calendar rows**: existing Edit and Delete buttons open the scope dialog first when `series_id` is set, then proceed.

## Out of scope (explicit)

- No exception/skip-date concept for events beyond the three-row split.
- No "edit past occurrences" of expenses that have been settled.
- No bulk UI for choosing a subset of dates — just the three scopes.
