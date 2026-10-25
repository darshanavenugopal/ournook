# Release notes

## 2026-10-25

### Changed: deleting the last expense of a repeat

When you delete the only expense showing for a repeat, the delete box now explains that deleting
only that one keeps the repeat adding new expenses. **All occurrences** is picked for you so the
repeat stops. You can still choose **Only this occurrence** to skip just that one.

### Fixed: "Unknown scope" when editing a repeating expense

Saving an edit with **This and following** failed with "Unknown scope". The app and the database
used different names for that choice. It now saves, and Undo puts the series back.

### Fixed: long forms no longer run off the screen

The edit expense form had grown taller than many laptop screens. Its top and the **Save changes**
button were cut off with no way to scroll, so you couldn't reach the "This and following" choice
that appears after saving. Forms now scroll inside the window when they don't fit. This applies
to every pop-up form, including adding an expense, events and tasks.

### Fixed: the button that saves a repeating edit now says Save

After you choose "Only this occurrence", "This and following" or "All occurrences" when editing,
the button that saves your change now says **Save** instead of **Edit**. It saves the change
straight away, as before. The same goes for repeating events and tasks.

### New: edit a repeating expense

Editing an expense that repeats now asks which ones to change, like repeating events do.

- **"Only this occurrence"** changes just that expense, as before.
- **"This and following"** changes that expense, the later ones and the ones still to come. The
  earlier ones stay as they were.
- **"All occurrences"** changes every expense in the series, past and future, and each keeps its
  own date. A new date moves the whole series.
- **Repeat settings** (how often, and when it ends) can now be changed in Edit. New settings
  replace the expenses you picked with the new dates, and any missed dates up to today are
  added. Picking "Never" stops the repeat: with "This and following" the chosen expense becomes
  the last one, and with "All occurrences" the expenses so far are kept.
- **Undo** after any of these puts the whole series back.

### Fixed: repeating expenses

- **No more double first expense.** Saving a repeating expense used to add the first one twice,
  and the copy counted toward "Ends after N times", so a 3-month repeat stopped a month early.
  Existing copies of this kind are removed (they can still be restored).
- **Repeats follow the date you pick**, in your nook's time zone. A monthly expense on the 31st
  now lands on the last day of shorter months and goes back to the 31st after, instead of
  sliding to the 28th for good. If the date you pick is in the past, the missed repeats are
  added straight away.
- **Repeats keep their category.** Existing repeats get their series' category back.
- **Repeats show up on their day.** Before, a repeat could appear up to a day late.
- **"This and following" deletes** go by the expense date you see, and no longer leave a copy
  behind.
- **Undo** now works after deleting a repeating expense (any of the three choices), and after
  adding or editing any expense.
- **The "Ends on" date** no longer shows a day late when you reopen it in time zones west of UTC.

### Fixed: editing a repeating event no longer leaves copies behind

Repeating events now follow the usual calendar rules when you edit them. Each occurrence keeps its
own date, and an edit changes only the occurrences you picked, without leaving extra copies.

- **"Only this occurrence"** changes just that date.
- **"This and following"** replaces every later occurrence, including ones you had edited on
  their own. Before, those stayed alongside the new times, so later dates showed the event twice.
  If you leave the end of the repeat alone, the series still ends where it did.
- **"All occurrences"** changes the title, description and location of every occurrence, and a
  new time or length moves the whole series. Before, it only changed part of the series once it
  had been edited, and it ignored a new start time.
- **Editing or deleting the last occurrence** of a series that ends after a set number of times,
  or on a date, no longer adds an extra occurrence after the end.
- **Repeating tasks:** unticking a completed repeating task and ticking it again no longer adds
  another copy of the next one.

Copies made before this fix stay on the calendar until you delete them with "Only this
occurrence".

### Fixed: edited or deleted repeats now show correctly in Google Calendar

Changing or deleting one occurrence of a repeating event made the subscribed calendar go wrong.
Google could show the series stopping at the change, show only the edited occurrence, or drop the
rest of the series. The feed now matches what you see in the app.

- **"This event" edits** show the edited occurrence on its own, with the rest of the series
  before and after it.
- **"This event" deletes** leave a gap on that date, and the series carries on afterwards.
- **"This and following" edits** show the original series up to the change, then the new times
  or repeat pattern from that date on.
- **Changing or deleting the first occurrence** no longer leaves a stray copy of it on its
  original date.
- **All-day repeats that end on a date** now state that end date in the format the calendar
  standard expects, so calendar apps stop them on the right day.

Google refreshes subscribed calendars on its own schedule, often every 12 to 24 hours, so fixes
can take a while to appear.

### Fixed: changing or deleting a repeat occurrence you'd already edited

If you edited one occurrence of a repeating event on its own, changing or deleting it again
didn't work. Deleting left it on the calendar, and editing it added a second copy.

- **Editing it again** now updates that occurrence in place. The app no longer asks which
  occurrences to change, because the edit only ever applies to that one.
- **"Only this occurrence"** now deletes an edited occurrence.
- **"This and following"** now removes every later occurrence of the series, including ones you
  had edited on their own and the rest of a series that an earlier edit had split. Before, those
  stayed on the calendar.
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
