import { createFileRoute } from '@tanstack/react-router'

type EventRow = {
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function pad(n: number) {
  return n.toString().padStart(2, '0')
}

// Timed events are emitted as UTC (`...Z`) and rendered in the viewer's local
// time by every major calendar app. All-day events use floating DATE values.
// We deliberately do not emit a VTIMEZONE block because events.starts_at is a
// `timestamptz` with no source-TZ column — UTC + DATE-only is RFC 5545 correct.
function toIcsUtc(iso: string): string {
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

function toIcsDate(iso: string): string {
  const d = new Date(iso)
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate())
  )
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function foldLine(line: string): string {
  if (line.length <= 75) return line
  const out: string[] = []
  let i = 0
  while (i < line.length) {
    const chunk = line.slice(i, i + (i === 0 ? 75 : 74))
    out.push(i === 0 ? chunk : ' ' + chunk)
    i += i === 0 ? 75 : 74
  }
  return out.join('\r\n')
}

function buildRRule(e: EventRow): string | null {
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

function buildVEvent(e: EventRow, dtstamp: string, alarm: boolean): string {
  const lines: string[] = ['BEGIN:VEVENT']
  const uid = `${e.series_id ?? e.id}@ournook.lovable.app`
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

export const Route = createFileRoute('/api/public/calendar/$token/ics')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const token = params.token

        if (!UUID_RE.test(token)) {
          return new Response('Not found', { status: 404 })
        }

        const url = new URL(request.url)
        const unitsParam = url.searchParams.get('units')
        const alarm = url.searchParams.get('alarm') !== '0'

        const requestedUnits = unitsParam
          ? unitsParam
              .split(',')
              .map((s) => s.trim())
              .filter((s) => UUID_RE.test(s))
          : null

        const { supabaseAdmin } = await import(
          '@/integrations/supabase/client.server'
        )

        const { data: profile, error: profileErr } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .eq('calendar_feed_token', token)
          .maybeSingle()

        if (profileErr || !profile) {
          return new Response('Not found', { status: 404 })
        }

        const { data: memberships, error: memErr } = await supabaseAdmin
          .from('unit_members')
          .select('unit_id')
          .eq('user_id', profile.id)

        if (memErr) {
          return new Response('Internal error', { status: 500 })
        }

        let unitIds = (memberships ?? []).map((m) => m.unit_id)
        if (requestedUnits && requestedUnits.length > 0) {
          const allowed = new Set(unitIds)
          unitIds = requestedUnits.filter((id) => allowed.has(id))
        }

        let events: EventRow[] = []

        if (unitIds.length > 0) {
          const { data, error } = await supabaseAdmin
            .from('events')
            .select(
              'id, unit_id, title, description, location_text, starts_at, ends_at, all_day, recurrence_freq, recurrence_interval, recurrence_count, recurrence_until, series_id, created_at, is_template, deleted_at',
            )
            .in('unit_id', unitIds)
            .is('deleted_at', null)
            .eq('is_template', false)

          if (error) {
            return new Response('Internal error', { status: 500 })
          }

          const seenSeries = new Set<string>()
          events = (data as EventRow[] | null ?? []).filter((e) => {
            if (e.series_id) {
              if (seenSeries.has(e.series_id)) return false
              seenSeries.add(e.series_id)
            }
            return true
          })
        }

        // Use unit name as calendar title when feed is scoped to exactly one unit.
        let calName = 'Nook'
        if (unitIds.length === 1) {
          const { data: u } = await supabaseAdmin
            .from('units')
            .select('name')
            .eq('id', unitIds[0])
            .maybeSingle()
          if (u?.name) calName = `Nook — ${u.name}`
        }

        const dtstamp = toIcsUtc(new Date().toISOString())
        const body = [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'PRODID:-//Nook//Calendar Feed//EN',
          'CALSCALE:GREGORIAN',
          'METHOD:PUBLISH',
          `X-WR-CALNAME:${escapeIcs(calName)}`,
          ...events.map((e) => buildVEvent(e, dtstamp, alarm)),
          'END:VCALENDAR',
        ].join('\r\n')

        return new Response(body, {
          status: 200,
          headers: {
            'Content-Type': 'text/calendar; charset=utf-8',
            'Cache-Control': 'private, max-age=3600',
            'Content-Disposition': 'inline; filename="nook.ics"',
          },
        })
      },
    },
  },
})
