Add pagination to the Tasks page (`src/routes/_authenticated.app.u.$unitId.reminders.tsx`) matching the Calendar List / Expenses pattern.

### Changes

1. **Imports**
   - Add `useMemo`, `useEffect` from react
   - Add `ChevronLeft`, `ChevronRight` from `lucide-react`

2. **State** (shared across both sections, one page-size selector)
   - `pageSize` (default `10`, options `10 / 25 / 50 / 100`)
   - `openPage` (default `1`) for Open section
   - `donePage` (default `1`) for Completed section
   - Reset both pages to `1` when `pageSize` or `assigneeFilters` change

3. **Derived values**
   - `openPageCount = Math.max(1, Math.ceil(open_.length / pageSize))`
   - `donePageCount = Math.max(1, Math.ceil(done.length / pageSize))`
   - `pagedOpen` / `pagedDone` slices
   - `firstShown` / `lastShown` per section

4. **Render**
   - Open section: render `pagedOpen` instead of `open_.map(...)`. Below the list, show pagination footer: "Showing X–Y of Z" + "Per page" Select on the left, Prev/Next with "Page N of M" on the right (Prev/Next hidden when `openPageCount === 1`).
   - Completed section (only when `showCompleted` is true): render `pagedDone` with its own footer, same layout. The same `pageSize` selector lives in the Open section's footer only (single source of truth); Completed footer just shows count + Prev/Next.

5. **No business-logic / schema changes** — purely presentational. Filter behavior, recurrence dialogs, and task CRUD stay identical.
