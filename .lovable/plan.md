## Plan: Add Select All / Clear to Category Filter

In `src/routes/_authenticated.app.u.$unitId.expenses.tsx`, inside the category-filter PopoverContent:

1. Add a small footer row below the checkbox list with two buttons:
   - **Select All** — selects every `categoryOptions` item plus `UNASSIGNED` in one click.
   - **Clear** — resets `categoryFilters` to an empty array (same as current "All categories" behavior).
2. Keep the existing checkbox list and "All categories" top-row untouched.
3. No state/schema changes beyond `setCategoryFilters` calls.

This is purely UI polish on the existing multi-select popover.