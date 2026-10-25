// Pure ICS-builder helpers. No I/O — safe to import from tests.

export type EventRow = {
  id: string
  unit_id: string
  title: string
  description: string | null
  location_text: string | null
  starts_at: string
  ends_at: string
  all_day: boolean
  recurrence_freq: string | null
  recurrence_interval: number
  recurrence_count: number | null
  recurrence_until: string | null
  series_id: string | null
  created_at: string
  deleted_at?: string | null
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function pad(n: number) {
  return n.toString().padStart(2, '0')
}

// Timed events are emitted as UTC (`...Z`) and rendered in the viewer's local
// time by every major calendar app. All-day events use floating DATE values.
// Recurring timed events are the exception: when the nook has a time zone they
// are emitted with `TZID=<IANA zone>` so each occurrence keeps the same local
// time across daylight-saving changes (a UTC DTSTART would drift by an hour).
// We emit IANA TZIDs without a VTIMEZONE block; Google, Apple and Outlook all
// resolve IANA names themselves.
export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

// Wall-clock time of `iso` in `tz`, as an ICS local DATE-TIME (no `Z`).
export function toIcsLocal(iso: string, tz: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00'
  const hour = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}${get('month')}${get('day')}T${hour}${get('minute')}${get('second')}`
}

export function toIcsUtc(iso: string): string {
  const d = new Date(iso)
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    'T' +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    'Z'
  )
}

export function toIcsDate(iso: string): string {
  const d = new Date(iso)
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate())
  )
}

export function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

// RFC 5545 §3.1: physical lines are limited to 75 octets (not characters).
// Count UTF-8 bytes and only break between code points, so multi-byte text
// (accents, em dashes, emoji) is never split mid-character.
export function foldLine(line: string): string {
  const encoder = new TextEncoder()
  if (encoder.encode(line).length <= 75) return line
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const ch of line) {
    const size = encoder.encode(ch).length
    // Continuation lines start with a space, which takes one of the 75 octets.
    const limit = out.length === 0 ? 75 : 74
    if (bytes + size > limit) {
      out.push(current)
      current = ''
      bytes = 0
    }
    current += ch
    bytes += size
  }
  out.push(current)
  return out.map((chunk, i) => (i === 0 ? chunk : ' ' + chunk)).join('\r\n')
}

export function buildRRule(e: EventRow): string | null {
  if (!e.recurrence_freq) return null
  const parts: string[] = [`FREQ=${e.recurrence_freq.toUpperCase()}`]
  if (e.recurrence_interval && e.recurrence_interval > 1) {
    parts.push(`INTERVAL=${e.recurrence_interval}`)
  }
  if (e.recurrence_count != null) {
    parts.push(`COUNT=${e.recurrence_count}`)
  } else if (e.recurrence_until) {
    // RFC 5545 §3.3.10: UNTIL must match DTSTART's type, so all-day series
    // (DTSTART;VALUE=DATE) take a DATE and timed series take UTC.
    parts.push(
      `UNTIL=${e.all_day ? toIcsDate(e.recurrence_until) : toIcsUtc(e.recurrence_until)}`,
    )
  }
  return parts.join(';')
}

export function buildVEvent(
  e: EventRow,
  dtstamp: string,
  alarm: boolean,
  timeZone: string | null = null,
): string {
  const lines: string[] = ['BEGIN:VEVENT']
  // RFC 5545: UID must be globally unique per VEVENT. Use the event's UUID
  // (not series_id) so every emitted VEVENT carries a distinct identifier.
  const uid = `${e.id}@ournook.lovable.app`
  lines.push(`UID:${uid}`)
  lines.push(`DTSTAMP:${dtstamp}`)

  if (e.all_day) {
    lines.push(`DTSTART;VALUE=DATE:${toIcsDate(e.starts_at)}`)
    const endDate = new Date(e.ends_at)
    const startDate = new Date(e.starts_at)
    if (
      endDate.getUTCFullYear() === startDate.getUTCFullYear() &&
      endDate.getUTCMonth() === startDate.getUTCMonth() &&
      endDate.getUTCDate() === startDate.getUTCDate()
    ) {
      const bumped = new Date(endDate.getTime() + 24 * 60 * 60 * 1000)
      lines.push(`DTEND;VALUE=DATE:${toIcsDate(bumped.toISOString())}`)
    } else {
      lines.push(`DTEND;VALUE=DATE:${toIcsDate(e.ends_at)}`)
    }
  } else if (e.recurrence_freq && isValidTimeZone(timeZone) && timeZone !== 'UTC') {
    lines.push(`DTSTART;TZID=${timeZone}:${toIcsLocal(e.starts_at, timeZone)}`)
    lines.push(`DTEND;TZID=${timeZone}:${toIcsLocal(e.ends_at, timeZone)}`)
  } else {
    lines.push(`DTSTART:${toIcsUtc(e.starts_at)}`)
    lines.push(`DTEND:${toIcsUtc(e.ends_at)}`)
  }

  lines.push(`SUMMARY:${escapeIcs(e.title)}`)
  if (e.description) lines.push(`DESCRIPTION:${escapeIcs(e.description)}`)
  if (e.location_text) lines.push(`LOCATION:${escapeIcs(e.location_text)}`)

  const rrule = buildRRule(e)
  if (rrule) lines.push(`RRULE:${rrule}`)

  if (alarm) {
    // All-day: notify ~15h before start (≈9am the day before for a midnight start).
    // Timed: 15 minutes before start.
    const trigger = e.all_day ? '-PT15H' : '-PT15M'
    lines.push('BEGIN:VALARM')
    lines.push('ACTION:DISPLAY')
    lines.push(`DESCRIPTION:${escapeIcs(e.title)}`)
    lines.push(`TRIGGER:${trigger}`)
    lines.push('END:VALARM')
  }

  lines.push('END:VEVENT')
  return lines.map(foldLine).join('\r\n')
}

export function buildVCalendar(opts: {
  calName: string
  events: EventRow[]
  dtstamp: string
  alarm: boolean
  // Calendar-level zone (X-WR-TIMEZONE); Google shows it as the calendar's zone.
  timeZone?: string | null
  // Per-unit zones, used for each event's TZID. Falls back to `timeZone`.
  unitTimeZones?: Record<string, string>
}): string {
  const { calName, events, dtstamp, alarm, timeZone = null, unitTimeZones = {} } = opts
  const header = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nook//Calendar Feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(calName)}`,
    ...(isValidTimeZone(timeZone) ? [`X-WR-TIMEZONE:${timeZone}`] : []),
  ].map(foldLine)
  return [
    ...header,
    ...events.map((e) =>
      buildVEvent(e, dtstamp, alarm, unitTimeZones[e.unit_id] ?? timeZone),
    ),
    'END:VCALENDAR',
  ].join('\r\n') + '\r\n'
}

export function filterUnits(
  memberUnitIds: string[],
  requestedUnits: string[] | null,
): string[] {
  if (!requestedUnits || requestedUnits.length === 0) return memberUnitIds
  const allowed = new Set(memberUnitIds)
  return requestedUnits.filter((id) => allowed.has(id))
}

// The zone most of the feed's units use, for the calendar-level label.
export function pickCalendarTimeZone(zones: string[]): string | null {
  const counts = new Map<string, number>()
  for (const z of zones) {
    if (isValidTimeZone(z)) counts.set(z, (counts.get(z) ?? 0) + 1)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [z, n] of counts) {
    if (n > bestCount) {
      best = z
      bestCount = n
    }
  }
  return best
}

// The app stores a repeating event as one or more rows that share a
// `series_id`. Editing or deleting part of a series doesn't patch the row; it
// ends ("truncates") the row before the change and adds new rows:
//   - "this" edit: a one-off row for the edited occurrence, plus a row that
//     restarts the original rule at the next occurrence;
//   - "this" delete: just the restart row;
//   - "this and future": a row with the new values from that occurrence on.
// Every row is a self-contained segment with its own rule, and the app shows
// all of them, so the feed emits each row as its own VEVENT (unique UID).
// Rules can differ between segments, so a single RRULE with RECURRENCE-ID
// overrides and EXDATEs can't represent them.
//
// Truncating at the first occurrence leaves a segment with no occurrences
// (COUNT=0, or UNTIL before the start). The app shows nothing for it, but in
// ICS the DTSTART always counts as an occurrence, so calendar apps would show
// a deleted or moved occurrence. Drop those rows.
export function hasOccurrences(e: EventRow): boolean {
  if (!e.recurrence_freq) return true
  if (e.recurrence_count != null) return e.recurrence_count > 0
  if (e.recurrence_until) {
    return new Date(e.recurrence_until).getTime() >= new Date(e.starts_at).getTime()
  }
  return true
}

export function feedEvents(events: EventRow[]): EventRow[] {
  return events.filter(hasOccurrences)
}
