# Release notes

## 2026-10-25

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
