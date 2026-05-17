
## Scope (phase 1, ship now)

1. **Currency dropdown — full ISO 4217 with top 20 pinned**
   - Replace the small list in `src/lib/currencies.ts` with the full ISO 4217 set (~170 codes, code + name + symbol).
   - Add an ordered `TOP_CURRENCIES` array (USD, EUR, GBP, INR, JPY, CNY, AUD, CAD, CHF, SGD, HKD, AED, SAR, ZAR, BRL, MXN, NZD, KRW, SEK, NOK).
   - Export a `getCurrencyOptions()` helper returning `[...top, divider, ...rest sorted alphabetically by code]`.
   - Wire into all currency selects: unit-create dialog (`_authenticated.app.index.tsx`), unit default-currency editor (`members.tsx`), and per-expense currency dropdown (`expenses.tsx`).

2. **"Paid by" restricted to unit members**
   - Audit `_authenticated.app.u.$unitId.expenses.tsx`: confirm the Paid By select sources from `unit_members` joined with `profiles` for the current `unitId` only (no global profile list, no invitees).
   - Same for the split-percentage rows. Invited-but-not-yet-joined emails must NOT appear.
   - No schema change — purely a query/UI verification + fix if needed.

3. **Calendar export / share (.ics, no OAuth)**
   - Add `src/lib/ics.ts` with two pure functions:
     - `eventToIcs(event)` → single VEVENT string
     - `eventsToIcs(events, calName)` → full VCALENDAR document
   - In `_authenticated.app.u.$unitId.calendar.tsx`:
     - **Per-event "Share" button** in the event detail popover → downloads `<title>.ics`.
     - **Top-bar "Export calendar" button** → downloads `<unit-name>-calendar.ics` containing all non-deleted future + past events for the unit.
   - Uses a Blob + `<a download>` trigger; works with Apple Calendar, Google Calendar (import), Outlook, etc. No OAuth, no server function needed.
   - Include: UID (event id), DTSTAMP, DTSTART/DTEND (or DATE for all-day), SUMMARY, DESCRIPTION, LOCATION (text + geo if lat/lng present).

4. **Defer Google Calendar push (phase 2)**
   - Leave existing schema (`events.google_event_id`, `google_oauth_tokens`) untouched.
   - Remove or hide the "Connect Google Calendar" button in `members.tsx` for now (or relabel as "Coming soon" and disable) so users don't hit a dead end.

5. **Defer event reminders (e.g. 15 min before)** — out of scope, no UI for it.

## Technical notes

- ISO 4217 list is static — bundle it as a TS const, no API call.
- ICS line endings must be CRLF (`\r\n`); long lines should be folded at 75 octets (helper handles this).
- `DTSTAMP` and timestamps in UTC (`YYYYMMDDTHHMMSSZ`); all-day uses `VALUE=DATE`.
- No new dependencies. No new migrations. No new secrets.

## Files touched

- `src/lib/currencies.ts` (rewrite with full list + helper)
- `src/lib/ics.ts` (new)
- `src/routes/_authenticated.app.u.$unitId.calendar.tsx` (Share + Export buttons)
- `src/routes/_authenticated.app.u.$unitId.expenses.tsx` (verify Paid-by source)
- `src/routes/_authenticated.app.u.$unitId.members.tsx` (disable Google connect button)
- `src/routes/_authenticated.app.index.tsx` (use new currency helper, if not already)

## Out of scope

- Google OAuth + one-way push (phase 2, separate PR)
- Event-time reminders / notifications (future)
