
# Add recurring expenses, events & reminders

Add a shared recurrence model to **expenses**, **events**, and **reminders** so users can set things like "monthly rent", "weekly trash day", or "yearly anniversary".

## What users will see

In each "Add expense / Add event / Add task" dialog, a new **Repeat** section:

- **Repeats**: Never (default) · Daily · Weekly · Monthly · Yearly
- **Every** `[N]` days/weeks/months/years (interval, default 1)
- **Ends**: Never · After `[N]` occurrences · On `[date]`

Examples:
- Rent → Monthly, every 1 month, never ends
- Trash day → Weekly, every 1 week, never ends
- Anniversary → Yearly, every 1 year, never ends
- Gym membership → Monthly, every 1 month, ends after 12 occurrences

Items that are part of a series show a small "🔁 repeats monthly" badge. Editing/deleting a single instance prompts: **"Just this one"** or **"This and all future"**.

## Data model (shared shape on all 3 tables)

Add to `expenses`, `events`, `reminders`:

| Column | Type | Purpose |
|---|---|---|
| `recurrence_freq` | text nullable | `daily` / `weekly` / `monthly` / `yearly`, NULL = one-off |
| `recurrence_interval` | int default 1 | "every N units" |
| `recurrence_count` | int nullable | max occurrences |
| `recurrence_until` | timestamptz nullable | end date |
| `series_id` | uuid nullable | groups all instances of one series |
| `is_template` | bool default false | the original "rule" row, not shown in lists |

A CHECK constraint ensures `recurrence_count` and `recurrence_until` are not both set.

## How instances are generated

Different per entity because the UX needs differ:

### Events (calendar) — virtual expansion
Store only the template. The calendar view expands occurrences in-memory for the visible date range (cheap, standard iCal pattern). No DB rows per occurrence. Edits to "just this one" create a real override row linked by `series_id` + occurrence date.

### Reminders / tasks — generate next on completion
Store the template + the current open instance. When the user marks the current one done, a trigger inserts the next occurrence (until count/until reached). Keeps "open tasks" list clean and avoids cluttering the future with hundreds of rows.

### Expenses — daily cron materializes due instances
A `pg_cron` job runs daily and inserts an expense row for every recurring template whose next due date is today or past. This way balances stay accurate without pre-creating years of rows. Splits are copied from the template.

## Technical details

**Migration** (one):
- Add the 6 columns above to `expenses`, `events`, `reminders`
- Add `expense_splits.is_template` so template splits aren't double-counted in balances (skip rows where parent expense `is_template = true`)
- New table `recurrence_overrides(series_id, occurrence_date, action, override_id)` for event "just this one" edits
- New SQL function `next_occurrence(freq, interval, from_ts)` returning the next timestamp
- New SQL function `materialize_due_expenses()` for cron
- Trigger `reminders_on_complete` → inserts next occurrence
- Enable `pg_cron` + schedule `materialize_due_expenses()` daily at 00:05 unit-local time (UTC for now; a follow-up can use `units.default_timezone`)

**Frontend**:
- New `<RecurrenceFields>` component used in all 3 add dialogs
- Update expense balance calculator to skip `is_template` rows
- Update calendar (`_authenticated.app.u.$unitId.calendar.tsx`) to expand events in the visible window using a client-side `expandOccurrences(event, rangeStart, rangeEnd)` helper
- Update reminder list, expense list, and event detail UIs to show a "🔁" badge + series info
- Edit/delete confirmation dialog with "Just this one / This and future" choice

**Out of scope (can follow up if needed):**
- Complex RRULEs (e.g. "2nd Tuesday of every month", weekday-only). MVP supports only fixed-interval daily/weekly/monthly/yearly.
- Timezone-aware cron per unit (uses UTC midnight initially).
- Editing a past occurrence retroactively.

## Open question

Should "Edit this and all future" be in MVP, or just "Edit just this one" + "Delete entire series"? The former is the common-but-fiddly calendar UX; the latter is simpler and covers 90% of cases. **My recommendation: ship the simpler version first** (single override + delete-series), add "edit future" later if requested.
