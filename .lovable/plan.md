## Goal
Add automated tests that parse the generated `.ics` output and verify VALARM, TZID/DATE handling, RRULE mapping, and the single-unit vs multi-unit behavior of the calendar feed.

## Approach
The current route handler in `src/routes/api/public/calendar/$token/ics.ts` mixes pure ICS-building logic with Supabase I/O. To make it testable without a live DB or Worker runtime, split out the pure pieces, then test them directly with Vitest. Add a thin integration test that drives the handler with a mocked `supabaseAdmin`.

### 1. Refactor (no behavior change)
Move pure helpers from `ics.ts` into a new file `src/routes/api/public/calendar/$token/ics-builder.ts`:
- `toIcsUtc`, `toIcsDate`, `escapeIcs`, `foldLine`, `pad`
- `buildRRule(e)`
- `buildVEvent(e, dtstamp, alarm)`
- `buildVCalendar({ calName, events, dtstamp, alarm })` — new helper that wraps the existing inline `BEGIN:VCALENDAR…END:VCALENDAR` assembly
- `filterUnits(memberUnitIds, requestedUnits)` — pure version of the units-intersection logic
- `dedupeBySeries(events)` — pure version of the `seenSeries` filter
- Export `UUID_RE` and the `EventRow` type

`ics.ts` re-imports these and keeps its handler shape identical.

### 2. Test infra
- Add dev deps: `vitest`, `@vitest/ui` (optional skipped), and a minimal `vitest.config.ts` with the existing Vite `@` alias.
- Add `"test": "vitest run"` to `package.json` scripts.
- Tests live in `src/routes/api/public/calendar/$token/__tests__/`.

### 3. Unit tests — `ics-builder.test.ts`
Use a tiny inline ICS parser (split on `\r\n`, unfold continuation lines starting with space, then group `BEGIN:`/`END:` blocks into objects keyed by property name with params). Assertions:

**VALARM**
- Timed event with `alarm=true` → exactly one `VALARM` block, `ACTION=DISPLAY`, `TRIGGER=-PT15M`, `DESCRIPTION` matches title.
- All-day event with `alarm=true` → `TRIGGER=-PT15H`.
- `alarm=false` → no `VALARM` block emitted.

**TZID / DATE handling**
- All-day event → `DTSTART` and `DTEND` carry `VALUE=DATE` param, values are 8-digit dates, no `TZID` param, no trailing `Z`, and `DTEND` is exclusive (start+1 day when single-day).
- Multi-day all-day event → `DTEND` equals the stored end date (not bumped).
- Timed event → `DTSTART`/`DTEND` end in `Z`, have no `TZID` or `VALUE` param, and round-trip to the original UTC instant.

**RRULE mapping**
- `recurrence_freq=daily, interval=1` → `RRULE:FREQ=DAILY` (no `INTERVAL`).
- `weekly, interval=2, count=10` → `FREQ=WEEKLY;INTERVAL=2;COUNT=10`.
- `monthly, until=...` → `FREQ=MONTHLY;UNTIL=<UTC basic format>`, ends with `Z`.
- `yearly` → `FREQ=YEARLY`.
- No `recurrence_freq` → no `RRULE` line.
- `count` wins over `until` when both are set.

**Escaping & folding**
- Title with `, ; \ \n` → escaped correctly in `SUMMARY`.
- Line >75 octets → folded with CRLF + leading space, and unfolds back to the original.

**Calendar wrapper (`buildVCalendar`)**
- Output contains `BEGIN:VCALENDAR`/`END:VCALENDAR`, `VERSION:2.0`, `PRODID`, `X-WR-CALNAME` reflecting passed name.
- Zero events → valid empty calendar (no VEVENTs).
- Multiple events → all appear, separated by CRLF.

**Pure filters**
- `dedupeBySeries` keeps the first occurrence per `series_id`, leaves non-recurring events untouched.
- `filterUnits(member, requested)` returns `member` when `requested` is null/empty, returns the intersection when provided, and drops requested ids not in `member`.

### 4. Integration test — `ics-route.test.ts`
Import the handler factory by extracting the `GET` handler body into an exported `handleIcsRequest({ request, params, deps })` function in `ics.ts` (deps = `{ getSupabaseAdmin }`), and re-wire the route to call it. Tests mock `deps.getSupabaseAdmin` with an in-memory fake that returns canned `profiles`, `unit_members`, `events`, and `units` rows. Cases:

**Single-unit feed**
- `?units=<id>` with a member of that one unit → response status 200, `Content-Type: text/calendar`, `X-WR-CALNAME` is `Nook — <unit name>`, only events from that unit appear.

**Multi-unit feed (default)**
- No `units` param, user belongs to two units → events from both units present, `X-WR-CALNAME:Nook` (generic).

**Multi-unit with explicit filter**
- `?units=a,b` where user only belongs to `a` → only `a`'s events present (b silently dropped).
- `?units=<not-a-member>` → zero VEVENTs, still 200.

**Auth/token**
- Non-UUID token → 404.
- Unknown token (no profile match) → 404.

**Alarm toggle end-to-end**
- `?alarm=0` → no `VALARM` in any VEVENT.

### 5. Out of scope
- No changes to the dialog component.
- No DB migrations.
- No VTIMEZONE blocks (kept floating UTC + DATE-only as documented in the source comment).
- No mocking of Supabase network — only the injected `getSupabaseAdmin` dep is faked.

## Files
- `src/routes/api/public/calendar/$token/ics-builder.ts` (new)
- `src/routes/api/public/calendar/$token/ics.ts` (refactor to import builders + export `handleIcsRequest`)
- `src/routes/api/public/calendar/$token/__tests__/ics-builder.test.ts` (new)
- `src/routes/api/public/calendar/$token/__tests__/ics-route.test.ts` (new)
- `vitest.config.ts` (new)
- `package.json` (add vitest dev dep + `test` script)
