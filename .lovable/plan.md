Convert the Tasks page assignee filter (`src/routes/_authenticated.app.u.$unitId.reminders.tsx`) from a single-select `<Select>` to a multi-select Popover matching the Expenses categories filter pattern.

Changes:
1. Replace `assigneeFilter: string` state with `assigneeFilters: string[]` (empty = all).
2. Update `filteredTasks` logic: empty array → show all; otherwise include task if its `assigned_to` (or `UNASSIGNED` sentinel when null) is in the list. "Me" is just the current user's id in the list.
3. Replace the `<Select>` with a `<Popover>` containing:
   - Trigger button showing "All assignees" / single name / "N assignees"
   - "All assignees" clear-row at top
   - Checkbox list: "Me" (current user), other members, "Unassigned"
   - Footer with "Select all" and "Clear" buttons
4. Add imports: `Popover`, `PopoverTrigger`, `PopoverContent`, `Checkbox`, `cn`. Remove now-unused `FILTER_ALL`/`FILTER_ME`/`FILTER_UNASSIGNED` Select-only constants if no longer referenced (keep `UNASSIGNED` sentinel for null assignees).
5. Keep the "No tasks match this filter" empty-state, triggered when `assigneeFilters.length > 0`.

No business-logic or schema changes.