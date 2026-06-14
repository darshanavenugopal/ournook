Cap recurring occurrences shown in list views to the next 6 months so heavy recurrences don't flood the lists.

### Where the clutter comes from
- **Events** (`src/routes/_authenticated.app.u.$unitId.calendar.tsx`): `expandOccurrences` runs from `year - 1` to `year + 2`, so a daily/weekly recurring event produces hundreds of rows in the List view and in the counts.
- **Tasks** (`src/routes/_authenticated.app.u.$unitId.reminders.tsx`): the DB trigger `create_next_reminder_occurrence` only inserts the *next* occurrence when the current one is completed, so the Open list naturally shows at most one row per series. No change needed there.

### Changes — `calendar.tsx` only

1. **Add a horizon constant** at the top of the component: `const LIST_HORIZON_MONTHS = 6;`

2. **Compute a windowed item list for the List view**:
   ```ts
   const listHorizonEnd = useMemo(() => {
     const d = new Date();
     d.setMonth(d.getMonth() + LIST_HORIZON_MONTHS);
     return d;
   }, []);
   const windowedItems = useMemo(
     () => calItems.filter((it) => it.start <= listHorizonEnd),
     [calItems, listHorizonEnd],
   );
   ```

3. **Drive the List from `windowedItems`** instead of `calItems`:
   - `sortedList` sorts `windowedItems`.
   - Pagination math (`pageCount`, `pagedList`, `firstShown`, `lastShown`) uses `sortedList` (already does) — so picks up the cap automatically.

4. **Footer hint**: when `windowedItems.length < calItems.length`, render a small muted line under the list footer:
   `"Showing the next 6 months. Switch to Calendar view for later dates."`

5. **Calendar grid view stays unchanged** — `BigCalendar` receives the full `calItems` so month/week/day cells still render every occurrence in their visible range. Month-cell badges (`countsByDay`) also stay on `calItems` so a future month a user navigates to still shows correct counts.

### No backend changes
Trigger-based task recurrence already self-limits to one open instance per series, so the Tasks page needs no edits.
