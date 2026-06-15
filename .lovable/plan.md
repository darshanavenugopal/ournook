## Change

In `src/routes/_authenticated.app.u.$unitId.expenses.tsx` (line 101), change the Supabase query order from:

```ts
.order("created_at", { ascending: false })
```

to:

```ts
.order("expense_date", { ascending: false })
.order("created_at", { ascending: false }) // tiebreaker for same-day entries
```

This makes the expense list sort by the actual expense date (the date the user picks when logging the expense), with the entry timestamp as a stable tiebreaker when two expenses share the same date.

No schema changes needed — `expense_date` already exists on the `expenses` table and is indexed (`expenses_unit_date_idx`). Pagination already in place keeps working unchanged.