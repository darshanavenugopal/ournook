## Export expenses as a spreadsheet

Add an "Export" button on the Expenses tab that downloads expenses as a CSV file (opens cleanly in Excel/Sheets, no extra dependencies, works on mobile).

### UX

- New **Export** button in the Expenses page header next to "Add Expense".
- Clicking opens a small dialog with:
  - **Range** radio: "All time" (default) · "Date range"
  - When "Date range" is picked: two date pickers (From / To), defaulted to first-of-month → today.
  - Optional checkbox: "Include settled expenses" (default on).
  - Optional checkbox: "Include recurring templates" (default off — templates aren't real spend).
- Primary button: **Download CSV** → triggers browser download named `expenses-<unit>-<YYYY-MM-DD>.csv`.

### CSV columns

`Date, Description, Amount, Currency, Paid by, Status, Recurring, Split (member: %)`

- `Date` = `created_at` in the unit's timezone, `YYYY-MM-DD`.
- `Paid by` = member display name (resolved from existing `members` map already loaded on the page).
- `Recurring` = "No" or e.g. "Every 2 weeks".
- `Split` = joined string like `Alice: 50% | Bob: 50%` from `expense_splits`.
- Rows sorted by date descending.
- Proper CSV quoting/escaping for commas, quotes, newlines.

### Technical

- New file `src/components/export-expenses-dialog.tsx` — dialog + form + download handler.
- New helper `src/lib/csv.ts` — tiny `toCSV(rows, headers)` utility (no new npm deps).
- In the export handler, fetch fresh data with the existing browser Supabase client:
  - `expenses` filtered by `unit_id`, `deleted_at IS NULL`, optional `is_template=false`, optional `status != 'settled'`, optional `created_at` between range.
  - `expense_splits` for those expense ids, joined client-side.
  - Member display names from already-cached `members` query (refetch if missing).
- Trigger download via Blob + `URL.createObjectURL` + temporary `<a download>`.
- No backend / migration / server function changes.

### Out of scope

- XLSX format (CSV is universally supported and avoids adding `xlsx`/`exceljs` to the bundle). Can be added later if requested.
- PDF export, email delivery, scheduled exports.
- Exporting reminders/events (this task is expenses-only).
