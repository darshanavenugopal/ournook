# Apply three repo migrations

Apply these files from `supabase/migrations/` to the database, in order, passing each file's contents byte-for-byte (no rewriting):

1. `20261025080000_reminder_next_occurrence_once.sql`
2. `20261025090000_recurring_expense_fixes.sql`
3. `20261025100000_edit_recurring_expense.sql`

If one fails, stop, report the error, and do not apply the later files. No app code changes.
