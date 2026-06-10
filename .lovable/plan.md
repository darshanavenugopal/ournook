## Problem
The `assigned_to` column on `reminders` currently accepts any `auth.users` id (or null). The UI already restricts the dropdown to unit members, but the database does not enforce this, so a crafted API call could assign a task to a user outside the unit.

## Solution

### Database — enforce at the row level
Create a `BEFORE INSERT OR UPDATE` trigger on `public.reminders` that rejects any row where `assigned_to` is non-null and the referenced user is **not** a member of that row's `unit_id`.

```text
validate_reminder_assignee()
  IF NEW.assigned_to IS NOT NULL AND
     NOT EXISTS (SELECT 1 FROM unit_members WHERE unit_id = NEW.unit_id AND user_id = NEW.assigned_to)
  THEN RAISE EXCEPTION ...
```

This covers:
- Direct `INSERT` / `UPDATE` via the JS client
- Recurring series updates via `update_reminders_future` (it uses `UPDATE` on the table, so the trigger fires)
- Future-occurrence creation via `create_next_reminder_occurrence` (the new row inherits the already-validated parent value)

### Client — no changes required
The add-task and edit-task dialogs already populate the Assignee `Select` from the unit members query, so the UI is already correctly scoped.

## Scope
- New migration: trigger + function.
- No TypeScript file changes needed.
