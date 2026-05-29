## Changes

**1. Reorder tabs** in `src/routes/_authenticated.app.u.$unitId.tsx`
Move Expenses to first position: Expenses, Lists, Calendar, Tasks.

**2. Client-side pagination for Expenses** in `src/routes/_authenticated.app.u.$unitId.expenses.tsx`
- Add `const PAGE_SIZE = 20` and `const [page, setPage] = useState(1)`.
- Slice the already-grouped/sorted expense list: `expenses.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE)`.
- Render existing shadcn `Pagination` component below the list with Prev / page numbers / Next, disabled at bounds.
- Reset page to 1 when expenses count changes (or when filters change, if any).
- Keep the running balance computation over the full dataset (not just current page) so totals stay correct.

## Out of scope
- No server-side pagination / `.range()` (current query fetches per-unit; client paging is sufficient and consumes zero extra DB credits).
- No schema, RLS, or query changes.
- No filtering/search additions.
