## Goal

Let each user subscribe to their unit's events in Google / Outlook / Apple Calendar via a personal ICS (iCalendar) feed URL. This is one-way (Nook → user's calendar), auto-refreshing in the user's calendar app every few hours.

## Why ICS feed (vs OAuth push)

- Zero per-user OAuth setup, works for all three providers identically.
- No background sync workers, no extra DB writes, no recurring credit cost.
- The user's calendar app does the polling; we just serve a text file.

## Subtask breakdown (do one per day to spread credit usage). Now only Subtask 1 should be executed. 

### Subtask 1 — Backend feed (do first)

1. Migration: add `calendar_feed_token uuid` (unique, default `gen_random_uuid()`) to `profiles`, plus a `regenerate_calendar_feed_token()` SQL function the user can call to rotate. GRANTs + RLS already in place on profiles.
2. New public server route `src/routes/api/public/calendar/$token.ics.ts`:
  - Look up profile by token using `supabaseAdmin` (service role, loaded inside handler).
  - For each unit the user is a member of, fetch non-deleted events.
  - Expand recurrence (daily/weekly/monthly/yearly with interval/count/until) into RRULE — emit one VEVENT per series using RRULE, not pre-expanded instances, so the feed stays small.
  - Return `text/calendar; charset=utf-8` with `Cache-Control: private, max-age=3600`.
  - Skip `is_template` rows; skip events with `deleted_at`.
3. No auth header required (the secret token in the URL is the auth). Token is per-user, rotatable.

## Technical notes

- `*.ics` route must be under `/api/public/` so it bypasses auth on the published site; security comes from the unguessable UUID token.
- Use a tiny hand-rolled ICS writer (~40 lines) instead of an npm dep — avoids Worker-incompat risk and keeps bundle small.
- RRULE mapping: `recurrence_freq` → `FREQ=DAILY|WEEKLY|MONTHLY|YEARLY`, `recurrence_interval` → `INTERVAL=`, `recurrence_count` → `COUNT=`, `recurrence_until` → `UNTIL=` (UTC).
- No edge functions, no cron, no external API calls = no ongoing cost.

## Credit-saving sequencing

Today :  Subtask 1 (migration + feed route). 