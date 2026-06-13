Add pagination to the Calendar page's List view (`src/routes/_authenticated.app.u.$unitId.calendar.tsx`). Calendar (month/week/day) view is unchanged.

## Behavior
- Default page size: 10 items per page.
- Page-size options: 10, 25, 50, 100.
- Controls render only in List mode, below the list.
- Page resets to 1 when page size, sort direction, or the underlying item count changes.
- If results fit on one page, hide pagination controls but keep the page-size selector.

## UI
Footer row under the list:
- Left: "Showing X–Y of Z" text, plus a small Select for "Per page" (10 / 25 / 50 / 100).
- Right: Prev / Next buttons with "Page N of M". Compact, matches existing outline-button styling. No need for numbered page links given expected volumes.

## Implementation
1. Add state: `pageSize` (default 10), `page` (default 1).
2. Derive `pageCount = max(1, ceil(sortedList.length / pageSize))`.
3. Clamp `page` via `useEffect` when `sortedList.length` or `pageSize` changes.
4. Slice `sortedList` → `pagedList` and render that instead of `sortedList` in the list map.
5. Render footer controls using existing `Select`/`Button` shadcn primitives.

No schema or business-logic changes; purely presentational.
