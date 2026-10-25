# Release notes

## 2026-10-25

### Fixed: calendar List view opens at today

The List view used to start at 1 January of last year, oldest first, so you had to page through
months of old events to reach this week. Repeating events also showed the date the series began
instead of the date of that repeat.

- **The list starts at today.** It shows what's coming up, soonest first, for the next 6 months.
- **Items are grouped by day**, with "Today", "Tomorrow" and the date as headings.
- **Past events are one tap away.** Use **Show past** to see earlier items, most recent first, and
  **Back to upcoming** to return. This replaces the old "Oldest first / Newest first" button.
- **Each repeat shows its own date and time.** A weekly Monday dinner now shows next Monday, not
  the Monday it was first created. Events that run past midnight show the end day too.

### Fixed: calendar feed now follows your nook's time zone

The subscribed calendar used to be labelled UTC, and repeating events could slip by an hour when
daylight saving started or ended. The feed now uses the **default time zone** from each nook's
settings.

- **Your calendar app shows the nook's time zone.** The feed now tells calendar apps which zone it
  uses (`X-WR-TIMEZONE`), so Google shows that zone instead of UTC.
- **Repeating events keep the same local time all year.** A weekly 7pm event stays at 7pm after
  the clocks change. One-off events were already correct and still are.
- **Feeds that cover several nooks** use each nook's own time zone for its repeating events. The
  calendar is labelled with the zone most of those nooks use.
- If a nook's time zone is still set to UTC, the feed stays in UTC. Set it in the nook's Settings
  → Default time zone.

Google refreshes subscribed calendars on its own schedule, often every 12 to 24 hours, so changes
can take a while to appear.

### Fixed: subscribing to your Nook calendar in Google Calendar

Adding the Nook calendar feed to Google Calendar often didn't work. This release fixes that.

- **One-click "Add to Google Calendar".** The button now opens Google Calendar's "Add calendar"
  prompt with your feed already filled in. You no longer need to copy a link and find the right
  settings page.
- **The feed link always points to the live app.** Before, the link was built from whatever address
  the app was opened on. If that was the Lovable editor or a preview, the link pointed somewhere
  Google can't reach. Links now always use `https://ournook.lovable.app`.
- **The "Feed URL" box shows the `https://` link.** It used to show a `webcal://` link, which
  Google's "From URL" setting often rejects. The "Add to Apple Calendar" button still uses
  `webcal://`.
- **Emoji and accents in event titles come through intact.** Long lines in the feed are now split
  by bytes, as the calendar standard (RFC 5545) requires, and never in the middle of a character.
  The feed file also ends with a final line break.

If you already tried to subscribe from an editor or preview link, remove that calendar from Google
and subscribe again from the app.
