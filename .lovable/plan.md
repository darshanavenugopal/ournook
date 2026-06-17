## Subtask 3 — Polish

### 1. Per-unit feed selection

**Route** `src/routes/api/public/calendar/$token/ics.ts`
- Read optional `units` query param: `new URL(request.url).searchParams.get("units")`.
- Parse as a comma-separated list of UUIDs; ignore malformed entries.
- After loading the user's memberships, intersect with the requested list (so a stale link can never expose units the user no longer belongs to).
- Empty / missing param → keep current behavior (all units, back-compatible).
- Add `X-WR-CALNAME` value: when one unit is selected, use that unit's `name` (single extra query); otherwise keep "Nook".

**UI** `src/components/subscribe-calendar-dialog.tsx`
- Add a query for the user's units (`unit_members` join `units` for `id, name`) when dialog opens. Only show selector if the user has 2+ units.
- Render a small checkbox list: "Include in this feed" with each unit name. Default: all checked.
- Compute the URLs reactively: when all are checked, omit the param; otherwise append `?units=id1,id2`. webcal/https/Outlook deep link all rebuild from the same base.
- Add tiny helper text: "Pick which nooks appear in this calendar feed."

### 2. Default VALARM (15-minute reminder)

**Route** — inside `buildVEvent`, append before `END:VEVENT`:
- Timed events: a single VALARM with `TRIGGER:-PT15M`, `ACTION:DISPLAY`, `DESCRIPTION` echoing the event title.
- All-day events: VALARM with `TRIGGER:-PT9H` relative to start (notifies at ~3pm the day before, the common Google default) — only when the row is all-day.
- Add `?alarm=0` query param escape hatch on the feed route to disable VALARMs for users who'd rather rely on their calendar's own defaults. Default is on. Surface a checkbox "Add a 15-min reminder to events" in the dialog (default checked) that toggles this param.

### 3. TZID / all-day handling

Current code is already RFC 5545-correct and needs no behavioral change:
- Timed events: emitted as UTC (`...Z`). Google/Apple/Outlook render in the viewer's local time — the right behavior since `events.starts_at` is `timestamptz` and we have no per-event source TZ stored.
- All-day events: `DTSTART;VALUE=DATE:` + `DTEND;VALUE=DATE:` (exclusive, bumped by 1 day when start/end are the same date) — floating dates, no TZ. Already implemented.

What's added for robustness:
- Emit a `BEGIN:VTIMEZONE`/`END:VTIMEZONE` block only if we ever introduce non-UTC TZIDs in the future — **not** added now (would be dead bytes). Leave a one-line code comment in the route explaining why we deliberately keep UTC + DATE-only.

### Out of scope (per "optional, only if needed")

- No VTIMEZONE block, no per-event timezone column migration.
- No DST recurrence edge cases beyond what RRULE already handles.
- No multi-calendar files or per-unit separate tokens — one token, one feed, filterable.

### Files touched

- `src/routes/api/public/calendar/$token/ics.ts` — accept `units` and `alarm` query params, intersect with memberships, emit VALARM, adjust `X-WR-CALNAME` for single-unit feeds, add clarifying comment.
- `src/components/subscribe-calendar-dialog.tsx` — fetch user's units, show per-unit checkboxes when >1, show VALARM toggle, rebuild URLs from current selections.

No DB migration. No new server function. No edge function. No cron.