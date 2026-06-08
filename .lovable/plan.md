## Standardize UI date format to `dd-MMM-yy`

Use `date-fns` `format(date, "dd-MMM-yy")` for date-only displays and `format(date, "dd-MMM-yy, h:mm a")` for datetime displays. Only display strings change — internal keys, form values, and CSV exports stay in `yyyy-MM-dd`.

### Files to change

1. **`src/lib/recurrence.ts`** (line 25)
   - Recurrence "until" text → `format(new Date(r.until), "dd-MMM-yy")`. Add `date-fns` import.

2. **`src/routes/_authenticated.app.u.$unitId.reminders.tsx`** (line 250)
   - `Due {task.due_at}` → `Due {format(new Date(task.due_at), "dd-MMM-yy, h:mm a")}`. Add import.

3. **`src/routes/_authenticated.app.u.$unitId.expenses.tsx`**
   - Line 377: expense list item date → `format(new Date(e.expense_date), "dd-MMM-yy")`.
   - Line 570: date picker trigger label → `format(expenseDate, "dd-MMM-yy")`.

4. **`src/components/edit-expense-dialog.tsx`** (line 149)
   - Date picker trigger label → `format(expenseDate, "dd-MMM-yy")`.

5. **`src/routes/_authenticated.app.u.$unitId.calendar.tsx`**
   - Line 373: selected-day dialog title → `format(selectedDay, "EEE, dd-MMM-yy")` (keep weekday for context).
   - Lines 429–430: event/task detail row → `format(new Date(...), "dd-MMM-yy, h:mm a")` for start and due; end stays time-only.

6. **`src/routes/_authenticated.app.index.tsx`** (line 318)
   - "Since {u.created_at}" → `format(new Date(u.created_at), "dd-MMM-yy")`. Add import.

### Not changed (internal / non-display)

- `calendar.tsx` lines 164, 346 — map keys in `yyyy-MM-dd` (internal).
- `calendar.tsx` line 393 — time-only label in agenda chip.
- `export-expenses-dialog.tsx` — CSV column + `<input type="date">` defaults need `yyyy-MM-dd`.
- `components/ui/calendar.tsx` — react-day-picker internals.
- `chart.tsx` — number formatting, unrelated.
