
## Goal
Let users optionally tag expenses with a category (Travel, Grocery, Dining, …). Default = none (shown as "Unassigned"). Categories appear in a dropdown on the add/edit forms and are listed on each expense row.

## Approach (simplest, lowest credit)
Single nullable `category` TEXT column on `expenses` — no separate table, no join, no new RLS. A fixed seed list of categories + any custom values already present in the unit's expenses populate the dropdown, so users can also type a new one without a DB change.

## Schema change (1 migration)
- `ALTER TABLE public.expenses ADD COLUMN category TEXT NULL;`
- No RLS / GRANT changes needed (inherits from existing `expenses rw` policy).
- No backfill — existing rows stay NULL → render as "Unassigned".

## Frontend changes
File: `src/routes/_authenticated.app.u.$unitId.expenses.tsx`
- Add `category` to the `expenses` select.
- New state `category` (default `""` = Unassigned) in the Add form.
- Build dropdown options from `DEFAULT_CATEGORIES = ["Travel", "Grocery", "Dining", "Utilities", "Entertainment", "Other"]` unioned with distinct non-null `category` values already on this unit's expenses, sorted alphabetically. First option is "Unassigned" (value = `""`).
- Insert payload: include `category: category || null` for both one-off and recurring template inserts.
- Render category as a small muted badge/tag next to description on each expense row (omit when null).

File: `src/components/edit-expense-dialog.tsx`
- Add `category` to `EditableExpense` type, state, dropdown (same options builder), and the `UPDATE expenses` payload (`category: category || null`).
- Pass the unit's existing categories list in as a prop (computed once in the parent) so we don't refetch.

## Out of scope
- No separate `expense_types` table, no admin UI to manage categories, no per-unit category management screen, no filtering/reporting by category, no migration of old "description contains 'travel'" rows.

## Technical details
```text
expenses
├── …existing columns
└── category TEXT NULL          ← new

Dropdown options (computed client-side):
  [""] ∪ DEFAULT_CATEGORIES ∪ DISTINCT(expenses.category WHERE unit_id = :u)
  display "" as "Unassigned"
```

Total surface: 1 migration, 2 edited files, 0 new components, 0 new deps.
