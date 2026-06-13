Update the Expenses page pagination to match the Calendar List implementation.

### Changes

1. **Replace hardcoded `PAGE_SIZE = 20` with stateful `pageSize`**
   - Default: `10`
   - Options: `10`, `25`, `50`, `100`

2. **Add a "Per page" `Select` dropdown** next to the pagination info text, using the existing `@/components/ui/select` primitives already imported.

3. **Add `ChevronLeft` and `ChevronRight` icons** to the Prev/Next buttons (import from `lucide-react`).

4. **Always show pagination footer when there are visible expenses**, not only when they exceed the page size:
   - Left side: "Showing X–Y of Z" text + "Per page" selector
   - Right side: Prev/Next buttons with "Page N of M" label between them
   - When `pageCount === 1`, hide the Prev/Next buttons but keep the info text and page-size selector.

5. **Reset page to 1** when `pageSize` or `categoryFilters` change (already resets on category filter; extend to page size).

### No schema or business-logic changes
Purely presentational. Uses existing shadcn UI components and the same slicing math already present in the file.