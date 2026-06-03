## Goal

Tapping any task row on the Tasks (reminders) page should open an edit dialog pre-filled with that task's data, letting the user modify title, notes, due date/time, and recurrence.

## Changes

**File: `src/routes/_authenticated.app.u.$unitId.reminders.tsx`**

1. Add an `editTarget` state (`Task | null`) on `TasksPage`. Pass an `onEdit` callback into `TaskRow`.
2. In `TaskRow`, wrap the main content area (title/notes/due block — everything except the checkbox and delete button) in a `<button>` that calls `onEdit(task)` on tap. Checkbox and delete button keep their own click handlers (use `e.stopPropagation()` so tapping them doesn't open the editor).
3. Add a new `EditTaskDialog` component (in the same file, mirroring the "New task" dialog's fields):
   - Controlled by `editTarget` (open when non-null).
   - Pre-fills `title`, `notes`, `dueDate`, `dueTime` (split the ISO `due_at` into local date + time strings), and `recurrence` from the task.
   - Save button:
     - For non-recurring tasks (`series_id == null`): a single `supabase.from("reminders").update({...}).eq("id", task.id)` writing title, notes, due_at, and recurrence fields. If recurrence is newly added, also set `series_id = crypto.randomUUID()`.
     - For recurring tasks (`series_id != null`): open the existing `RecurrenceScopeDialog` with `action="edit"` and apply the chosen scope:
       - `this` → update just this row via `supabase.from("reminders").update(...)`.
       - `future` → call existing RPC `update_reminders_future(_series, _from = task.due_at, _patch jsonb, _all = false)`.
       - `all` → same RPC with `_all = true`.
     - The RPC already accepts title/notes/recurrence fields. `due_at` is intentionally NOT included in scope-edit (matches the existing RPC contract — per-occurrence date stays as-is); for `this`-scope edits we do write `due_at` directly.
   - On success: close dialog, invalidate `["reminders", unitId]`, toast.
4. Reuse the existing `combineDateTime` helper and `RecurrenceFields` / `RecurrenceScopeDialog` components — no new files.

## Technical notes

- The "New task" dialog's body can stay inline; the edit dialog duplicates its field markup but binds to its own local state seeded from `editTarget`. Keeping them separate avoids contorting the existing add flow.
- Splitting `due_at` ISO → date + time: `const d = new Date(task.due_at); dateStr = local YYYY-MM-DD; timeStr = local HH:MM`.
- No DB migration needed — `update_reminders_future` already exists and supports the title/notes/recurrence patch.
- No changes to lists, expenses, or other routes.
