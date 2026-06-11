## Plan: Multi-select category filter for Expenses

In `src/routes/_authenticated.app.u.$unitId.expenses.tsx`:

- Replace `categoryFilter: string` state with `categoryFilters: string[]` (each entry is a category name, or the `UNASSIGNED` sentinel). Empty array = "All categories".
- Replace the `<Select>` trigger with a `Popover` containing a checkbox list:
  - "All categories" row (toggles clear-all)
  - One checkbox per option in `categoryOptions`
  - "Unassigned" checkbox at the bottom
  - Trigger button shows: "All categories" when empty, the single name when one selected, or "N categories" when multiple.
- Update `matchesCategory(cat)`:
  - If `categoryFilters.length === 0` → true
  - If `cat == null` → return `categoryFilters.includes(UNASSIGNED)`
  - Else → `categoryFilters.includes(cat)`
- Update the summary header subtitle (line 228–230) to show the joined names, or "N selected" if more than 2.
- Update the `useEffect` and `useMemo` dependency arrays from `categoryFilter` to `categoryFilters`.

No DB/schema changes. No changes to the Add/Edit expense dialogs — only the list filter.
