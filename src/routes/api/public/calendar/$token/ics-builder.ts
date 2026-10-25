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
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function pad(n: number) {
  return n.toString().padStart(2, '0')
}

// Timed events are emitted as UTC (`...Z`) and rendered in the viewer's local
// time by every major calendar app. All-day events use floating DATE values.
// We deliberately do not emit a VTIMEZONE block because events.starts_at is a
// `timestamptz` with no source-TZ column — UTC + DATE-only is RFC 5545 correct.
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
    parts.push(`UNTIL=${toIcsUtc(e.recurrence_until)}`)
  }
  return parts.join(';')
}

export function buildVEvent(
  e: EventRow,
  dtstamp: string,
  alarm: boolean,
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
}): string {
  const { calName, events, dtstamp, alarm } = opts
  const header = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nook//Calendar Feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(calName)}`,
  ].map(foldLine)
  return [
    ...header,
    ...events.map((e) => buildVEvent(e, dtstamp, alarm)),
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

export function dedupeBySeries(events: EventRow[]): EventRow[] {
  const seen = new Set<string>()
  return events.filter((e) => {
    if (!e.series_id) return true
    if (seen.has(e.series_id)) return false
    seen.add(e.series_id)
    return true
  })
}
