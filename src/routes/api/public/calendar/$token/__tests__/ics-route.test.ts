import { describe, expect, it } from 'vitest'
import { handleIcsRequest, type IcsDeps } from '../ics'
import type { EventRow } from '../ics-builder'
import { getChildren, getProp, parseIcs } from './ics-parser'

const TOKEN = '11111111-1111-1111-1111-111111111111'
const UID = 'uuuuuuuu-uuuu-uuuu-uuuu-uuuuuuuuuuuu'
const UNIT_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const UNIT_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const UNIT_C = 'cccccccc-cccc-cccc-cccc-cccccccccccc'

function ev(overrides: Partial<EventRow> = {}): EventRow & {
  is_template: boolean
  deleted_at: string | null
} {
  return {
    id: overrides.id ?? 'e',
    unit_id: UNIT_A,
    title: 'T',
    description: null,
    location_text: null,
    starts_at: '2026-06-18T14:00:00Z',
    ends_at: '2026-06-18T15:00:00Z',
    all_day: false,
    recurrence_freq: null,
    recurrence_interval: 1,
    recurrence_count: null,
    recurrence_until: null,
    series_id: null,
    created_at: '2026-01-01T00:00:00Z',
    is_template: false,
    deleted_at: null,
    ...overrides,
  } as any
}

type Fixture = {
  profileToken?: string
  memberships: { unit_id: string }[]
  events: ReturnType<typeof ev>[]
  units: { id: string; name: string; default_timezone?: string }[]
}

function makeDeps(f: Fixture): IcsDeps {
  const profileToken = f.profileToken ?? TOKEN
  return {
    getSupabaseAdmin: async () => {
      const builder = (table: string) => {
        const state: any = { table, filters: [] as Array<[string, any, any]> }
        const chain: any = {
          select: () => chain,
          eq: (col: string, val: any) => {
            state.filters.push(['eq', col, val])
            return chain
          },
          in: (col: string, vals: any[]) => {
            state.filters.push(['in', col, vals])
            return chain
          },
          is: (col: string, val: any) => {
            state.filters.push(['is', col, val])
            return chain
          },
          maybeSingle: async () => {
            if (table === 'calendar_feed_tokens') {
              const tok = state.filters.find(
                (x: any) => x[0] === 'eq' && x[1] === 'token',
              )?.[2]
              if (tok === profileToken) return { data: { user_id: UID }, error: null }
              return { data: null, error: null }
            }
            if (table === 'units') {
              const id = state.filters.find(
                (x: any) => x[0] === 'eq' && x[1] === 'id',
              )?.[2]
              const u = f.units.find((x) => x.id === id)
              return { data: u ?? null, error: null }
            }
            return { data: null, error: null }
          },
          then: (resolve: any) => {
            // For non-.maybeSingle() awaits (unit_members + events list)
            if (table === 'unit_members') {
              resolve({ data: f.memberships, error: null })
            } else if (table === 'units') {
              const inFilter = state.filters.find((x: any) => x[0] === 'in')
              const ids: string[] = inFilter ? inFilter[2] : []
              resolve({ data: f.units.filter((u) => ids.includes(u.id)), error: null })
            } else if (table === 'events') {
              const inFilter = state.filters.find((x: any) => x[0] === 'in')
              const ids: string[] = inFilter ? inFilter[2] : []
              const rows = f.events.filter(
                (e) => ids.includes(e.unit_id) && !e.deleted_at && !e.is_template,
              )
              resolve({ data: rows, error: null })
            } else {
              resolve({ data: null, error: null })
            }
          },
        }
        return chain
      }
      return { from: builder } as any
    },
  }
}

function req(token: string, qs = ''): { request: Request; params: { token: string } } {
  return {
    request: new Request(`https://example.com/api/public/calendar/${token}/ics${qs}`),
    params: { token },
  }
}

describe('handleIcsRequest', () => {
  it('rejects non-UUID token with 404', async () => {
    const res = await handleIcsRequest(req('not-a-uuid'), makeDeps({
      memberships: [], events: [], units: [],
    }))
    expect(res.status).toBe(404)
  })

  it('unknown token → 404', async () => {
    const res = await handleIcsRequest(
      req('22222222-2222-2222-2222-222222222222'),
      makeDeps({ memberships: [], events: [], units: [] }),
    )
    expect(res.status).toBe(404)
  })

  it('single-unit feed via ?units → calName uses unit name, only that unit\'s events', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_A}`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }, { unit_id: UNIT_B }],
        events: [
          ev({ id: 'a1', unit_id: UNIT_A, title: 'A1' }),
          ev({ id: 'b1', unit_id: UNIT_B, title: 'B1' }),
        ],
        units: [{ id: UNIT_A, name: 'Home' }],
      }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toContain('text/calendar')
    const cal = parseIcs(await res.text())
    expect(getProp(cal, 'X-WR-CALNAME')?.value).toBe('Nook — Home')
    const titles = getChildren(cal, 'VEVENT').map((v) => getProp(v, 'SUMMARY')?.value)
    expect(titles).toEqual(['A1'])
  })

  it('multi-unit feed (no ?units) → all events, generic calName', async () => {
    const res = await handleIcsRequest(
      req(TOKEN),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }, { unit_id: UNIT_B }],
        events: [
          ev({ id: 'a1', unit_id: UNIT_A, title: 'A1' }),
          ev({ id: 'b1', unit_id: UNIT_B, title: 'B1' }),
        ],
        units: [
          { id: UNIT_A, name: 'Home' },
          { id: UNIT_B, name: 'Beach' },
        ],
      }),
    )
    expect(res.status).toBe(200)
    const cal = parseIcs(await res.text())
    expect(getProp(cal, 'X-WR-CALNAME')?.value).toBe('Nook')
    const titles = getChildren(cal, 'VEVENT')
      .map((v) => getProp(v, 'SUMMARY')?.value)
      .sort()
    expect(titles).toEqual(['A1', 'B1'])
  })

  it('?units filters silently drops non-member ids', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_A},${UNIT_C}`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [
          ev({ id: 'a1', unit_id: UNIT_A, title: 'A1' }),
          ev({ id: 'c1', unit_id: UNIT_C, title: 'C1' }),
        ],
        units: [{ id: UNIT_A, name: 'Home' }],
      }),
    )
    const cal = parseIcs(await res.text())
    const titles = getChildren(cal, 'VEVENT').map((v) => getProp(v, 'SUMMARY')?.value)
    expect(titles).toEqual(['A1'])
  })

  it('?units of only non-member → zero VEVENTs, still 200', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_C}`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [ev({ id: 'a1', unit_id: UNIT_A })],
        units: [],
      }),
    )
    expect(res.status).toBe(200)
    const cal = parseIcs(await res.text())
    expect(getChildren(cal, 'VEVENT')).toHaveLength(0)
  })

  it('?alarm=0 → no VALARM emitted', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?alarm=0`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [ev({ id: 'a1', unit_id: UNIT_A })],
        units: [{ id: UNIT_A, name: 'Home' }],
      }),
    )
    const cal = parseIcs(await res.text())
    const v = getChildren(cal, 'VEVENT')[0]
    expect(getChildren(v, 'VALARM')).toHaveLength(0)
  })

  it('default → VALARM present with correct trigger per event type', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_A}`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [
          ev({ id: 't', unit_id: UNIT_A, title: 'Timed' }),
          ev({
            id: 'd',
            unit_id: UNIT_A,
            title: 'Allday',
            all_day: true,
            starts_at: '2026-06-18T00:00:00Z',
            ends_at: '2026-06-18T00:00:00Z',
          }),
        ],
        units: [{ id: UNIT_A, name: 'Home' }],
      }),
    )
    const cal = parseIcs(await res.text())
    const events = getChildren(cal, 'VEVENT')
    const byTitle = Object.fromEntries(
      events.map((v) => [getProp(v, 'SUMMARY')?.value, v]),
    )
    expect(getProp(getChildren(byTitle['Timed'], 'VALARM')[0], 'TRIGGER')?.value).toBe('-PT15M')
    expect(getProp(getChildren(byTitle['Allday'], 'VALARM')[0], 'TRIGGER')?.value).toBe('-PT15H')
  })

  it('RRULE round-trip through the route', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_A}&alarm=0`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [
          ev({
            id: 'r',
            unit_id: UNIT_A,
            title: 'Recurring',
            recurrence_freq: 'weekly',
            recurrence_interval: 2,
            recurrence_count: 10,
          }),
        ],
        units: [{ id: UNIT_A, name: 'Home' }],
      }),
    )
    const cal = parseIcs(await res.text())
    expect(getProp(getChildren(cal, 'VEVENT')[0], 'RRULE')?.value).toBe(
      'FREQ=WEEKLY;INTERVAL=2;COUNT=10',
    )
  })

  it('uses the unit default time zone: X-WR-TIMEZONE and TZID on recurring events', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_A}`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [
          ev({ id: 'once', starts_at: '2026-06-18T14:00:00Z', ends_at: '2026-06-18T15:00:00Z' }),
          ev({
            id: 'weekly',
            starts_at: '2026-06-18T14:00:00Z',
            ends_at: '2026-06-18T15:00:00Z',
            recurrence_freq: 'weekly',
          }),
        ],
        units: [{ id: UNIT_A, name: 'Home', default_timezone: 'America/New_York' }],
      }),
    )
    const cal = parseIcs(await res.text())
    expect(getProp(cal, 'X-WR-TIMEZONE')?.value).toBe('America/New_York')
    const [once, weekly] = getChildren(cal, 'VEVENT')
    expect(getProp(once, 'DTSTART')?.value).toBe('20260618T140000Z')
    const start = getProp(weekly, 'DTSTART')!
    expect(start.params.TZID).toBe('America/New_York')
    expect(start.value).toBe('20260618T100000')
  })

  it('unit time zone UTC → no TZID, X-WR-TIMEZONE UTC', async () => {
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_A}`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [ev({ id: 'weekly', recurrence_freq: 'weekly' })],
        units: [{ id: UNIT_A, name: 'Home', default_timezone: 'UTC' }],
      }),
    )
    const cal = parseIcs(await res.text())
    expect(getProp(cal, 'X-WR-TIMEZONE')?.value).toBe('UTC')
    const start = getProp(getChildren(cal, 'VEVENT')[0], 'DTSTART')!
    expect(start.params.TZID).toBeUndefined()
    expect(start.value).toBe('20260618T140000Z')
  })

  it('edited occurrence → every row of the series is in the feed, deleted rows are not', async () => {
    const series = { series_id: 'series-1', recurrence_freq: 'weekly' }
    const res = await handleIcsRequest(
      req(TOKEN, `?units=${UNIT_A}&alarm=0`),
      makeDeps({
        memberships: [{ unit_id: UNIT_A }],
        events: [
          ev({ ...series, id: 'head', starts_at: '2026-06-01T18:00:00Z', ends_at: '2026-06-01T19:00:00Z', recurrence_count: 2 }),
          ev({ series_id: 'series-1', id: 'override', starts_at: '2026-06-15T19:00:00Z', ends_at: '2026-06-15T20:00:00Z' }),
          ev({ ...series, id: 'tail', starts_at: '2026-06-22T18:00:00Z', ends_at: '2026-06-22T19:00:00Z', recurrence_count: 3 }),
          ev({ series_id: 'series-1', id: 'gone', deleted_at: '2026-06-10T00:00:00Z' }),
          ev({ ...series, id: 'emptied', recurrence_count: 0 }),
        ],
        units: [{ id: UNIT_A, name: 'Home', default_timezone: 'Europe/London' }],
      }),
    )
    const cal = parseIcs(await res.text())
    expect(getChildren(cal, 'VEVENT').map((v) => getProp(v, 'UID')?.value)).toEqual([
      'head@ournook.lovable.app',
      'override@ournook.lovable.app',
      'tail@ournook.lovable.app',
    ])
  })
})
