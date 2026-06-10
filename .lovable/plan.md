## Add assignee filter to Tasks page

Add a filter control at the top of the Tasks page (`src/routes/_authenticated.app.u.$unitId.reminders.tsx`) so users can narrow the task list by assignee.

### UI
- Place a `Select` next to the existing "Add task" button, labeled by its current value.
- Options:
  - **All** (default)
  - **Me** (current user)
  - **Unassigned**
  - One option per unit member (excluding self, since "Me" covers it), showing each member's display name.

### Behavior
- Filtering is client-side over the already-fetched `tasks` array, applied before splitting into Open / Completed sections. The Open/Completed counts reflect the filtered set.
- Selection lives in local component state only (not in the URL) for this iteration.
- Empty state ("No tasks yet.") is replaced with a filter-aware message ("No tasks match this filter.") when the filter hides all rows but tasks exist.

### Out of scope
- No changes to the add/edit dialog, database, or RLS — assignee dropdown filtering inside the dialog is already correct.
- No URL/search-param persistence (can be added later if desired).