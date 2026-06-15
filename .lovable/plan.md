## Add date range filter to Expenses tab

### Scope
Filter the entire Expenses page (Balances, Totals, list, pagination, and Export) by `expense_date`. Default = last 3 months (today minus 90 days → today).

### UI
Add a date range control to `src/routes/_authenticated.app.u.$unitId.expenses.tsx`, placed in the summary card header next to the category filter:

- Trigger: outline Button showing the current range, e.g. "Last 3 months" or "Jan 5 – Apr 5, 2026".
- Popover content:
  - Preset buttons: **Last 30 days**, **Last 3 months** (default), **Last 6 months**, **Year to date**, **All time**, **Custom**.
  - When Custom is picked: two `<Input type="date">` fields (From / To) wired the same way as `ExportExpensesDialog`.
- State: `rangeFrom: Date | null`, `rangeTo: Date | null` (null = unbounded / All time). Initialize to last 3 months.

### Filtering behavior
Add a `matchesDateRange(expenseDate)` helper alongside `matchesCategory`. Apply it everywhere category is currently applied:
- `balancesByCurrency` useMemo
- `totalsByCurrency` useMemo
- `visibleExpenses` useMemo (drives the list + pagination)

Reset `page` to 1 when the range changes (extend the existing `useEffect`).

Update the summary header subtitle to include the active range alongside the existing category chip (e.g. "· Last 3 months").

### Export
`ExportExpensesDialog` already supports "All time" vs "Date range". Change it to:
- Accept optional `initialFrom?: string`, `initialTo?: string`, `initialRange?: "all" | "range"` props.
- Pass the page's current range into those props from `expenses.tsx`.
- Default the radio to `"range"` when the page range is bounded, `"all"` when unbounded; pre-fill the From/To inputs with the page values (yyyy-MM-dd).

User can still override inside the dialog before downloading — but out of the box it matches what's on screen, satisfying "export should correspond to the date range selected".

### Notes
- No DB / schema changes. The existing `expenses_unit_date_idx (unit_id, expense_date DESC)` already supports range queries; client-side filter is fine here since the page already loads all expenses.
- Recurring templates (`is_template = true`) are already excluded from visible list; keep that behavior. Templates have no meaningful `expense_date`, so the date filter only applies to non-template rows (matches current logic).