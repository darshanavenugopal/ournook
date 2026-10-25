import { createFileRoute } from '@tanstack/react-router'
import {
  buildVCalendar,
  dedupeBySeries,
  filterUnits,
  pickCalendarTimeZone,
  toIcsUtc,
  UUID_RE,
  type EventRow,
} from './ics-builder'

type SupabaseAdmin = {
  from: (table: string) => any
}

export type IcsDeps = {
  getSupabaseAdmin: () => Promise<SupabaseAdmin>
}

const defaultDeps: IcsDeps = {
  getSupabaseAdmin: async () => {
    const mod = await import('@/integrations/supabase/client.server')
    return mod.supabaseAdmin as unknown as SupabaseAdmin
  },
}

export async function handleIcsRequest(
  { request, params }: { request: Request; params: { token: string } },
  deps: IcsDeps = defaultDeps,
): Promise<Response> {
  const token = params.token
  if (!UUID_RE.test(token)) return new Response('Not found', { status: 404 })

  const url = new URL(request.url)
  const unitsParam = url.searchParams.get('units')
  const alarm = url.searchParams.get('alarm') !== '0'
  const requestedUnits = unitsParam
    ? unitsParam.split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s))
    : null

  const supabaseAdmin = await deps.getSupabaseAdmin()

  const { data: profile, error: profileErr } = await supabaseAdmin
    .from('calendar_feed_tokens')
    .select('user_id')
    .eq('token', token)
    .maybeSingle()

  if (profileErr || !profile) return new Response('Not found', { status: 404 })

  const { data: memberships, error: memErr } = await supabaseAdmin
    .from('unit_members')
    .select('unit_id')
    .eq('user_id', profile.user_id)

  if (memErr) return new Response('Internal error', { status: 500 })

  const memberIds = (memberships ?? []).map((m: { unit_id: string }) => m.unit_id)
  const unitIds = filterUnits(memberIds, requestedUnits)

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

    if (error) return new Response('Internal error', { status: 500 })
    events = dedupeBySeries((data as EventRow[] | null) ?? [])
  }

  let calName = 'Nook'
  const unitTimeZones: Record<string, string> = {}
  if (unitIds.length > 0) {
    const { data: units } = await supabaseAdmin
      .from('units')
      .select('id, name, default_timezone')
      .in('id', unitIds)
    const rows = (units ?? []) as Array<{ id: string; name: string | null; default_timezone: string | null }>
    for (const u of rows) {
      if (u.default_timezone) unitTimeZones[u.id] = u.default_timezone
    }
    if (unitIds.length === 1 && rows[0]?.name) calName = `Nook — ${rows[0].name}`
  }
  const timeZone = pickCalendarTimeZone(Object.values(unitTimeZones))

  const dtstamp = toIcsUtc(new Date().toISOString())
  const body = buildVCalendar({ calName, events, dtstamp, alarm, timeZone, unitTimeZones })

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=3600',
      'Content-Disposition': 'inline; filename="nook.ics"',
    },
  })
}

export const Route = createFileRoute('/api/public/calendar/$token/ics')({
  server: {
    handlers: {
      GET: async ({ params, request }) => handleIcsRequest({ request, params }),
    },
  },
})
