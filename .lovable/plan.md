## Goal

Add a Delete action inside `EditTaskDialog` so a task can be deleted from anywhere the dialog opens — including the Calendar tab (today there's no delete path when reaching a task via the calendar). The Tasks page row-level delete button stays as-is.

## Changes

### `src/components/edit-task-dialog.tsx`

1. Add a destructive **Delete** button in the dialog footer (left-aligned, `variant="destructive"`, `Trash2` icon).
2. Click behavior mirrors the Tasks page:
   - Non-recurring task → call `supabase.rpc("soft_delete_reminder", { _id: task.id })`, toast with an Undo action that calls `restore_reminder`.
   - Recurring task (has `series_id`) → open the existing `RecurrenceScopeDialog` with `action="delete"`, then on confirm call:
     - `this` → `soft_delete_reminder`
     - `future` → `soft_delete_reminders_future` with `_series` and `_from = task.due_at ?? now`
     - `all` → `soft_delete_series_reminder`
3. Reuse the existing `scopePending` / `RecurrenceScopeDialog` plumbing by tracking whether the pending scope is for `edit` or `delete` (new local `pendingAction: "edit" | "delete" | null`). Pass that to `RecurrenceScopeDialog` via its `action` prop.
4. After a successful delete: `onSaved()` (so parents refresh queries) and `onClose()`.

### No other file changes

- Calendar (`_authenticated.app.u.$unitId.calendar.tsx`) already opens `EditTaskDialog` and already invalidates `calendar-tasks` + `reminders` in `onSaved`, so the calendar view updates automatically after delete.
- Tasks page (`reminders.tsx`) already invalidates `reminders` in `onSaved`. The per-row delete button stays.

## Notes

- No DB, schema, RLS, or routing changes — all RPCs already exist (`soft_delete_reminder`, `restore_reminder`, `soft_delete_reminders_future`, `soft_delete_series_reminder`).
- Uses existing semantic tokens via `Button variant="destructive"`; no new colors.
