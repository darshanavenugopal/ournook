## Goal

On the Calendar tab, tapping a task chip opens the same edit dialog used on the Tasks tab, pre-filled with that task.

## Changes

**New file: `src/components/edit-task-dialog.tsx`**
- Move the existing `EditTaskDialog` (and the `splitLocalDateTime` + `combineDateTime` helpers it needs, plus the `Task` type) out of `reminders.tsx` into this shared component.
- Export `EditTaskDialog` and the `Task` type.
- Keep the existing API: `{ task: Task | null, unitId: string, onClose, onSaved }`. Internal `RecurrenceScopeDialog` flow stays unchanged.

**Edit: `src/routes/_authenticated.app.u.$unitId.reminders.tsx`**
- Remove the inline `EditTaskDialog`, `splitLocalDateTime`, and local `Task` type.
- Import `EditTaskDialog` and `Task` from `@/components/edit-task-dialog`.
- Keep `combineDateTime` here (still used by the "New task" add flow) — or import from the shared file. Simpler: re-export `combineDateTime` from the shared file and import it here.

**Edit: `src/routes/_authenticated.app.u.$unitId.calendar.tsx`**
1. Widen the `calendar-tasks` query to `select("*")` so rows have `series_id`, `occurrence_index`, recurrence fields, `unit_id`, etc. that the edit dialog needs.
2. Add `editingTask` state (`Task | null`).
3. In `openItem`, for `it.kind === "task"` set `editingTask = it.resource as Task` instead of the current toast/no-op.
4. Render `<EditTaskDialog task={editingTask} unitId={unitId} onClose={() => setEditingTask(null)} onSaved={() => { qc.invalidateQueries({ queryKey: ["calendar-tasks", unitId] }); qc.invalidateQueries({ queryKey: ["reminders", unitId] }); }} />` at the bottom of `CalendarPage`.

## Notes

- No DB, schema, or routing changes.
- Event chips on the calendar keep their current behavior — only task chips wire into the new dialog.
- Cache invalidation covers both Calendar and Tasks views so edits are reflected everywhere.
