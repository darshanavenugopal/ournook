**Plan**

1. **Harden the ICS builder output**
   - Keep `DTSTART`, `DTEND`, and `DTSTAMP` as strict UTC `YYYYMMDDTHHMMSSZ` for timed events.
   - Keep all-day events as RFC 5545 `VALUE=DATE` because all-day dates must not use date-time format.
   - Ensure each `VEVENT` uses a unique event UUID-based `UID`, not a shared recurring series id.

2. **Make CRLF line endings explicit everywhere**
   - Centralize ICS joining so calendar output always uses `\r\n` between every line/component.
   - Avoid accidental `\n`-only output from nested event strings.

3. **Make line folding RFC-safe**
   - Update folding so no physical output line exceeds 75 characters.
   - Apply folding to every emitted property line, including calendar headers and nested `VALARM` lines.

4. **Extend automated coverage**
   - Add/adjust tests that parse the generated `.ics` and verify:
     - all physical lines are `\r\n` terminated and max 75 characters,
     - timed date-time fields match strict UTC format,
     - every `VEVENT` has a unique UUID-based `UID`,
     - all-day `DATE` handling remains correct,
     - alarms and recurrence rules still parse correctly.

**Files expected to change**
- `src/routes/api/public/calendar/$token/ics-builder.ts`
- `src/routes/api/public/calendar/$token/__tests__/ics-builder.test.ts`

No database or subscription UI changes are needed for this fix.