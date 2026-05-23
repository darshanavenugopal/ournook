
## Goal

Let users set/override the transaction date when adding an expense, instead of relying on `created_at`. Defaults to today.

## Database

Migration on `public.expenses`:
- Add `expense_date timestamptz NOT NULL DEFAULT now()`.
- Backfill existing rows: `UPDATE expenses SET expense_date = created_at`.
- Index: `CREATE INDEX expenses_unit_date_idx ON expenses(unit_id, expense_date DESC)`.

Recurring expenses: `materialize_due_expenses()` will be updated to also set `expense_date = t.next_occurrence_at` on the inserted instance (so generated occurrences carry the correct date).

No RLS changes — existing `expenses rw` policy covers the column.

## UI — `AddExpenseDialog` (`src/routes/_authenticated.app.u.$unitId.expenses.tsx`)

- New state `expenseDate: Date` initialized to `new Date()` (reset on dialog open in `initialize()`).
- Add a compact inline date picker between the Amount/Currency row and "Paid by":
  - Label: "Date"
  - shadcn Popover + Button trigger showing `format(expenseDate, "PPP")` and a `CalendarIcon`.
  - `PopoverContent` with `<Calendar mode="single" selected={expenseDate} onSelect={...} className="p-3 pointer-events-auto" />`.
  - No min/max restriction (past or future allowed).
- On submit, include `expense_date: expenseDate.toISOString()` in both the template insert (when recurring) and the immediate-instance insert.

## UI — Expense list

In the expenses list render, replace `new Date(e.created_at).toLocaleDateString()` with `new Date(e.expense_date).toLocaleDateString()` so the displayed "date" matches what the user chose. `created_at` continues to be used for sort order (no change) to keep newest-added expenses on top; we can revisit sorting later if needed.

## Export dialog

`src/components/export-expenses-dialog.tsx`:
- Use `expense_date` instead of `created_at` for the CSV "Date" column.
- Date-range filter (when active) filters on `expense_date` instead of `created_at`.

## Types

`src/integrations/supabase/types.ts` will auto-regenerate after the migration — no manual edit.

## Out of scope

- Editing the date on existing expenses (only set at creation).
- Changing balance/sort logic.
- Time-of-day picker (date only, stored as midnight UTC of the chosen day via `Date` ISO string).
