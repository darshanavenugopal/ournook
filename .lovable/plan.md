## Add task assignment to nook members

### Schema (migration)
- Add `assigned_to uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL` to `public.reminders`.
- Extend `public.update_reminders_future(_series, _from, _patch, _all)` to also apply `assigned_to` from `_patch` (treat key presence → set, nullable).
- Propagate `assigned_to` in `public.create_next_reminder_occurrence()` so future occurrences inherit the assignee.

### Data access
- Reuse existing membership query pattern (members page already fetches `unit_members` joined with `profiles`). Add a lightweight query in the reminders page + edit dialog: select `unit_members(user_id, profiles(display_name, email))` for the current `unit_id`. Pass `members` into `EditTaskDialog`.

### UI: Add Task dialog (`reminders.tsx`)
- Add an "Assignee" `Select` (Unassigned / each member by display name). State: `assignedTo: string | null`.
- Include `assigned_to: assignedTo` in the insert payload.

### UI: Edit Task dialog (`edit-task-dialog.tsx`)
- Accept `members` prop. Add Assignee `Select` populated from members. Initialize from `task.assigned_to`.
- Include `assigned_to` in `buildPatch()` for single edits.
- In `saveWithScope` "future/all" branch, include `assigned_to` in the RPC `_patch` jsonb.

### UI: Task row display
- Under the title (next to the due-date line), render text `Assigned to <display name>` when `assigned_to` is set. Resolve name from the members list passed in.

### Types
- Extend the local `Task` type in `edit-task-dialog.tsx` with `assigned_to: string | null`.
- Regenerated `types.ts` will reflect the new column after the migration runs.

### Out of scope
- No notifications, no filtering by assignee, no permissions changes (any unit member can assign to any member, consistent with existing RLS).
