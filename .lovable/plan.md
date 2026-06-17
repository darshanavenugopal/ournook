## Subtask 2 — Subscribe-in-calendar UI

### 1. New component: `src/components/subscribe-calendar-dialog.tsx`

A self-contained dialog component invoked from the Calendar tab toolbar.

**Data:**
- On open, query the current user's `profiles.calendar_feed_token` via `supabase.from("profiles").select("calendar_feed_token").eq("id", user.id).single()`. Cached via React Query (`["calendar-feed-token", userId]`).
- Build feed URLs from `window.location.origin` + the token:
  - `httpsUrl = ${origin}/api/public/calendar/${token}/ics`
  - `webcalUrl = httpsUrl.replace(/^https?:/, "webcal:")`

**UI:**
- Read-only `<Input>` showing the `webcal://` URL with a Copy button (uses `navigator.clipboard.writeText`, toast on success).
- Three one-tap buttons in a stacked block:
  - **Apple / iOS** — `<a href={webcalUrl}>` (native subscribe prompt on macOS/iOS).
  - **Google** — opens `https://calendar.google.com/calendar/u/0/r/settings/addbyurl` in a new tab, with helper text "Paste the URL above into the Add by URL field." A second Copy-https-URL button is shown next to it (Google's add-by-url page requires `https://`, not `webcal://`).
  - **Outlook** — `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(httpsUrl)}&name=${encodeURIComponent("Our Nook — " + unitName)}` in a new tab.
- **Regenerate link** button — calls `supabase.rpc("regenerate_calendar_feed_token")`, on success updates the cached token, invalidates the query, and toasts "Old link disabled. New link is live." with a confirm step (`AlertDialog`-style inline confirm) because it invalidates any existing subscriptions.
- Helper text at the bottom: "Read-only feed. Calendars refresh on their own schedule (usually every few hours). Keep this link private — anyone with it can see your events."

### 2. Wire into Calendar tab

In `src/routes/_authenticated.app.u.$unitId.calendar.tsx`:
- Import `SubscribeCalendarDialog` and a `Rss` (or `CalendarPlus`) icon from `lucide-react`.
- Add a new `<Button variant="outline" size="sm">` labeled "Subscribe" in the toolbar (line ~327, next to Export), that opens the dialog. Pass `unitName` from the existing `unit` query for use in the Outlook deep link name.

### 3. No backend changes

Subtask 1 already shipped:
- `profiles.calendar_feed_token` column
- `regenerate_calendar_feed_token()` SQL function
- `/api/public/calendar/$token/ics` server route

This subtask is UI-only. No new server functions, no migrations, no edge functions, no cron — keeps credit usage minimal.

### Technical notes

- Use `webcal://` for Apple deep link and the displayed copy field (Apple/iOS auto-subscribes; Outlook desktop also handles `webcal://`).
- Use `https://` for the Google "Add by URL" paste flow and the Outlook web `addfromweb?url=` param (it expects http(s)).
- Regenerate is destructive — confirm before calling. After success, immediately re-render with the new token so the user can copy the fresh URL.
- Dialog only fetches the token when opened (lazy) to avoid an extra request on every Calendar tab visit.