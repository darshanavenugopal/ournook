Make the existing category filter actually filter both the balance dashboard and the expense list below.

**Single file:** `src/routes/_authenticated.app.u.$unitId.expenses.tsx`

### Changes

1. **Filter balances (`balancesByCurrency`)**
   - Add `categoryFilter` as a dependency to the existing `balancesByCurrency` `useMemo`.
   - Before processing each expense, check:
     - `categoryFilter === "__all__"` → include
     - `categoryFilter === "__unassigned__"` → include only if `e.category == null`
     - otherwise → include only if `e.category === categoryFilter`

2. **Filter expense list (`visibleExpenses`)**
   - Apply the exact same category check to `visibleExpenses` before pagination.
   - The paginated `pagedExpenses`, page count, and "Showing X–Y of Z" label will automatically reflect the filtered set.

3. **Reset page on filter change**
   - Add a `useEffect` that sets `page` to `1` whenever `categoryFilter` changes.
   - Prevents being stuck on an empty page when switching from a large category to a small one while on a high page number.

No schema changes, no new queries, no new dependencies — purely client-side filtering of data already loaded into the component.