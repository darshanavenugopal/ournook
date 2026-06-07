## Problem

On the Calendar's month view, when a date has multiple items:
- react-big-calendar clips chips and shows its own "+N more" overlay popup, which covers the date cell and intercepts taps.
- The current "selected day" panel only renders below the calendar after the date header button is hit, which on mobile is often missed because the chips/overlay sit on top.
- Result: tapping a busy date appears to do nothing, and tasks on that day can't be opened.

## Fix

Route every "open this day" interaction through a single dialog so it works regardless of how many items the day has.

### `src/routes/_authenticated.app.u.$unitId.calendar.tsx`

1. **Day-detail dialog.** Add a `Dialog` (using the existing `@/components/ui/dialog`) that opens whenever `selectedDay` is set. It renders the same list currently shown in the inline "selected day" panel (`itemsForSelectedDay`) — task/event icon, title, time, click to call `openItem(it)`. Closing the dialog clears `selectedDay`.
   - Keep the existing inline panel removed (replaced by the dialog) so we have one source of truth on mobile and desktop.

2. **Make the whole day cell tappable.** Pass `BigCalendar` a `components.month.dateCellWrapper` that wraps the default cell in a div with an `onClick` setting `selectedDay` to that cell's date. This covers the empty area of the cell, not just the small date-header button, so taps on busy days reliably register.
   - Keep the existing `dateHeader` button (with count badge) — it still calls `setSelectedDay(d)`, now opening the dialog.

3. **Intercept "+N more".** Pass `onShowMore={(_events, d) => setSelectedDay(d)}` to `BigCalendar`. This replaces react-big-calendar's default overlay with our dialog, so "+N more" lists everything (events + tasks) in the same familiar UI and each row opens its editor on click.

4. **Chip click still works.** `onSelectEvent` keeps calling `openItem`, so tapping a visible chip continues to open the event/task edit dialog directly. No change to `EditTaskDialog` / event edit flow.

## Notes

- No DB, schema, query, or routing changes.
- Pure UI fix in `calendar.tsx`. `EditTaskDialog` and the events edit dialog are reused as-is.
- The day-detail dialog uses existing semantic tokens (`bg-card`, `border-border`, `text-muted-foreground`, `text-primary`) — no new colors.
