## Edit expense via tap-to-open modal

Add inline editing to the expenses ledger. Tapping any expense row opens a pre-filled modal; saving issues a targeted UPDATE on that expense row and its splits, then refreshes the list.

### UX

- Each expense row in `src/routes/_authenticated.app.u.$unitId.expenses.tsx` becomes clickable (cursor-pointer, keyboard accessible).
- Clicking opens an "Edit expense" Dialog pre-filled with: description, amount, currency, expense_date, paid_by, and per-member split percentages.
- Existing row controls (Settle, Delete) keep working and do NOT trigger edit — stop event propagation on those buttons.
- Footer: "Cancel" + "Save changes". Validates splits sum to 100 (same as Add).
- On save: toast success, close modal, invalidate `["expenses", unitId]`.

### Recurring expenses

- For non-recurring expenses: straightforward update of the single row.
- For expenses tied to a `series_id` (have a template parent): on save, show the existing `RecurrenceScopeDialog` ("this / future / all") — mirrors the delete pattern already used. MVP scope: only "this occurrence" is implemented in this round; "future" and "all" are deferred (button disabled or hidden) to avoid expanding scope. → I'll confirm below.

### Data writes (localized UPDATE)

Per the user's note ("localized database UPDATE matching the row's Expense_ID"):

1. `UPDATE expenses SET description, amount, currency, paid_by, expense_date WHERE id = :expenseId` (RLS already covers unit membership).
2. Splits: `DELETE FROM expense_splits WHERE expense_id = :expenseId` then `INSERT` the new rows. (Simpler and consistent with how Add works — splits are 2 rows.)
3. Do NOT touch `series_id`, `is_template`, recurrence fields, `status`, `created_at`, or the template row.

No schema/migration changes. No new RPC.

### Files

- `src/routes/_authenticated.app.u.$unitId.expenses.tsx` — make rows clickable, add `EditExpenseDialog` controlled by selected expense state.
- New `src/components/edit-expense-dialog.tsx` — extracted edit modal (keeps the route file manageable). Reuses `RecurrenceFields` is NOT needed (recurrence not editable in MVP). Uses `Calendar` + `Popover` for date, same currency selects as Add.

### Out of scope (call out)

- Editing recurrence rules of a series.
- Bulk edit across a series (deferred — only single-occurrence edit in MVP).
- Editing settled expenses is allowed (no special guard) — let me know if you want settled rows to be read-only.

### Question for you

For an expense that's part of a recurring series, should "Save changes" edit:
- (a) only this occurrence (simplest, my default), or
- (b) prompt this/future/all like delete does?

I'll proceed with (a) unless you say otherwise.
