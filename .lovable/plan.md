## Changes (UI only, `src/routes/_authenticated.app.u.$unitId.expenses.tsx`)

**1. Category filter state**
- Add `const [categoryFilter, setCategoryFilter] = useState<string>("__all__")`.
- Build filter options from existing `categoryOptions` plus a synthetic "Unassigned" entry (value `__unassigned__`, matches `category === null` — reuses existing `UNASSIGNED` constant).

**2. Filter dropdown in Balances header**
- Inside the Balances card, replace the plain `<h2>` row with a flex row: heading on the left, compact shadcn `<Select>` on the right.
- Options: "All categories" (default) | each category from `categoryOptions` | "Unassigned".
- Heading text reflects the active filter, e.g. `Balances (open) · Travel` or `Balances (open) · Unassigned`. When `__all__`, unchanged.
- Purely presentational — does NOT yet filter the underlying `balancesByCurrency` computation or expense list (that's step 3/4, out of scope for this turn).

## Out of scope
- No changes to `balancesByCurrency`, `visibleExpenses`, or pagination behaviour.
- No schema, query, or export changes.
