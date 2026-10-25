import { describe, expect, it } from 'vitest'
import {
  buildRRule,
  buildVCalendar,
  buildVEvent,
  escapeIcs,
  feedEvents,
  hasOccurrences,
  filterUnits,
  foldLine,
  isValidTimeZone,
  pickCalendarTimeZone,
  toIcsLocal,
  type EventRow,
} from '../ics-builder'
import { getChildren, getProp, getProps, parseIcs } from './ics-parser'

const DTSTAMP = '20260101T000000Z'

function ev(overrides: Partial<EventRow> = {}): EventRow {
  return {
    id: 'e1',
    unit_id: 'u1',
    title: 'Sample',
    description: null,
    location_text: null,
    starts_at: '2026-06-18T14:00:00Z',
    ends_at: '2026-06-18T15:30:00Z',
    all_day: false,
    recurrence_freq: null,
    recurrence_interval: 1,
    recurrence_count: null,
    recurrence_until: null,
    series_id: null,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function wrap(vevent: string): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', vevent, 'END:VCALENDAR'].join('\r\n')
}

describe('VALARM', () => {
  it('timed event with alarm=true → one VALARM, ACTION DISPLAY, TRIGGER -PT15M', () => {
    const cal = parseIcs(wrap(buildVEvent(ev({ title: 'Lunch' }), DTSTAMP, true)))
    const valarms = getChildren(cal.children[0], 'VALARM')
    expect(valarms).toHaveLength(1)
    expect(getProp(valarms[0], 'ACTION')?.value).toBe('DISPLAY')
    expect(getProp(valarms[0], 'TRIGGER')?.value).toBe('-PT15M')
    expect(getProp(valarms[0], 'DESCRIPTION')?.value).toBe('Lunch')
  })

  it('all-day event with alarm=true → TRIGGER -PT15H', () => {
    const cal = parseIcs(
      wrap(
        buildVEvent(
          ev({ all_day: true, starts_at: '2026-06-18T00:00:00Z', ends_at: '2026-06-18T00:00:00Z' }),
          DTSTAMP,
          true,
        ),
      ),
    )
    const valarm = getChildren(cal.children[0], 'VALARM')[0]
    expect(getProp(valarm, 'TRIGGER')?.value).toBe('-PT15H')
  })

  it('alarm=false → no VALARM emitted', () => {
    const cal = parseIcs(wrap(buildVEvent(ev(), DTSTAMP, false)))
    expect(getChildren(cal.children[0], 'VALARM')).toHaveLength(0)
  })
})

describe('TZID / DATE handling', () => {
  it('all-day single-day → DTEND is start+1 (exclusive), DATE value, no TZID, no Z', () => {
    const cal = parseIcs(
      wrap(
        buildVEvent(
          ev({ all_day: true, starts_at: '2026-06-18T00:00:00Z', ends_at: '2026-06-18T00:00:00Z' }),
          DTSTAMP,
          false,
        ),
      ),
    )
    const v = cal.children[0]
    const start = getProp(v, 'DTSTART')!
    const end = getProp(v, 'DTEND')!
    expect(start.params.VALUE).toBe('DATE')
    expect(end.params.VALUE).toBe('DATE')
    expect(start.params.TZID).toBeUndefined()
    expect(end.params.TZID).toBeUndefined()
    expect(start.value).toMatch(/^\d{8}$/)
    expect(start.value).toBe('20260618')
    expect(end.value).toBe('20260619')
    expect(start.value.endsWith('Z')).toBe(false)
  })

  it('multi-day all-day → DTEND uses stored end date as-is', () => {
    const cal = parseIcs(
      wrap(
        buildVEvent(
          ev({ all_day: true, starts_at: '2026-06-18T00:00:00Z', ends_at: '2026-06-20T00:00:00Z' }),
          DTSTAMP,
          false,
        ),
      ),
    )
    const v = cal.children[0]
    expect(getProp(v, 'DTEND')?.value).toBe('20260620')
  })

  it('timed event → UTC Z form, no TZID, no VALUE param, round-trips', () => {
    const cal = parseIcs(
      wrap(
        buildVEvent(
          ev({ starts_at: '2026-06-18T14:00:00Z', ends_at: '2026-06-18T15:30:00Z' }),
          DTSTAMP,
          false,
        ),
      ),
    )
    const v = cal.children[0]
    const start = getProp(v, 'DTSTART')!
    expect(start.value).toBe('20260618T140000Z')
    expect(start.params.TZID).toBeUndefined()
    expect(start.params.VALUE).toBeUndefined()
    // Round trip
    const m = start.value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/)!
    const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`
    expect(new Date(iso).getTime()).toBe(new Date('2026-06-18T14:00:00Z').getTime())
  })
})

describe('RRULE mapping', () => {
  const rr = (over: Partial<EventRow>) => buildRRule(ev(over))

  it('daily, interval=1 → FREQ=DAILY (no INTERVAL)', () => {
    expect(rr({ recurrence_freq: 'daily', recurrence_interval: 1 })).toBe('FREQ=DAILY')
  })

  it('weekly, interval=2, count=10', () => {
    expect(
      rr({ recurrence_freq: 'weekly', recurrence_interval: 2, recurrence_count: 10 }),
    ).toBe('FREQ=WEEKLY;INTERVAL=2;COUNT=10')
  })

  it('monthly with until → UTC basic format ending Z', () => {
    const out = rr({
      recurrence_freq: 'monthly',
      recurrence_interval: 1,
      recurrence_until: '2026-12-31T23:59:59Z',
    })
    expect(out).toBe('FREQ=MONTHLY;UNTIL=20261231T235959Z')
  })

  it('all-day series with until → UNTIL as a DATE', () => {
    const out = rr({
      all_day: true,
      starts_at: '2026-06-18T00:00:00Z',
      ends_at: '2026-06-18T00:00:00Z',
      recurrence_freq: 'weekly',
      recurrence_until: '2026-07-01T23:59:59.999Z',
    })
    expect(out).toBe('FREQ=WEEKLY;UNTIL=20260701')
  })

  it('yearly minimal', () => {
    expect(rr({ recurrence_freq: 'yearly', recurrence_interval: 1 })).toBe('FREQ=YEARLY')
  })

  it('no recurrence_freq → null (no RRULE line emitted)', () => {
    expect(rr({ recurrence_freq: null })).toBeNull()
    const cal = parseIcs(wrap(buildVEvent(ev(), DTSTAMP, false)))
    expect(getProp(cal.children[0], 'RRULE')).toBeUndefined()
  })

  it('count wins over until when both set', () => {
    const out = rr({
      recurrence_freq: 'daily',
      recurrence_interval: 1,
      recurrence_count: 5,
      recurrence_until: '2026-12-31T00:00:00Z',
    })
    expect(out).toBe('FREQ=DAILY;COUNT=5')
  })
})

describe('escaping and folding', () => {
  it('escapes , ; \\ and newline', () => {
    expect(escapeIcs('a, b; c\\d\ne')).toBe('a\\, b\\; c\\\\d\\ne')
  })

  it('folds long lines and unfolds back to original via parser', () => {
    const long = 'X'.repeat(200)
    const folded = foldLine(`SUMMARY:${long}`)
    expect(folded.includes('\r\n ')).toBe(true)
    const cal = parseIcs(
      wrap(buildVEvent(ev({ title: long }), DTSTAMP, false)),
    )
    expect(getProp(cal.children[0], 'SUMMARY')?.value).toBe(long)
  })

  it('folds by UTF-8 octets without splitting multi-byte characters', () => {
    const title = '🎉 Birthday — café '.repeat(10)
    const folded = foldLine(`SUMMARY:${title}`)
    const encoder = new TextEncoder()
    for (const line of folded.split('\r\n')) {
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75)
      expect(line.includes('\uFFFD')).toBe(false)
      expect(/[\uD800-\uDBFF]$/.test(line)).toBe(false)
    }
    const cal = parseIcs(wrap(buildVEvent(ev({ title }), DTSTAMP, false)))
    expect(getProp(cal.children[0], 'SUMMARY')?.value).toBe(title)
  })
})

describe('buildVCalendar', () => {
  it('wraps with required headers and X-WR-CALNAME', () => {
    const text = buildVCalendar({
      calName: 'Nook — Home',
      events: [],
      dtstamp: DTSTAMP,
      alarm: false,
    })
    const cal = parseIcs(text)
    expect(cal.name).toBe('VCALENDAR')
    expect(getProp(cal, 'VERSION')?.value).toBe('2.0')
    expect(getProp(cal, 'PRODID')?.value).toContain('Nook')
    expect(getProp(cal, 'X-WR-CALNAME')?.value).toBe('Nook — Home')
    expect(getChildren(cal, 'VEVENT')).toHaveLength(0)
  })

  it('emits one VEVENT per event', () => {
    const text = buildVCalendar({
      calName: 'Nook',
      events: [ev({ id: 'a', title: 'A' }), ev({ id: 'b', title: 'B' })],
      dtstamp: DTSTAMP,
      alarm: false,
    })
    const cal = parseIcs(text)
    const titles = getChildren(cal, 'VEVENT').map(
      (v) => getProp(v, 'SUMMARY')?.value,
    )
    expect(titles).toEqual(['A', 'B'])
  })

  it('uses CRLF line endings', () => {
    const text = buildVCalendar({
      calName: 'Nook',
      events: [],
      dtstamp: DTSTAMP,
      alarm: false,
    })
    expect(text.includes('\r\n')).toBe(true)
  })
})

describe('pure filters', () => {
  it('filterUnits → returns member ids when requested is null/empty', () => {
    expect(filterUnits(['a', 'b'], null)).toEqual(['a', 'b'])
    expect(filterUnits(['a', 'b'], [])).toEqual(['a', 'b'])
  })

  it('filterUnits → intersection, drops non-members', () => {
    expect(filterUnits(['a', 'b'], ['a', 'c'])).toEqual(['a'])
    expect(filterUnits(['a'], ['x'])).toEqual([])
  })

  it('feedEvents → keeps every row of a series, drops only empty segments', () => {
    const events = [
      ev({ id: '1', series_id: 's1', recurrence_freq: 'weekly', recurrence_count: 3 }),
      ev({ id: '2', series_id: 's1' }),
      ev({ id: '3', series_id: 's1', recurrence_freq: 'weekly', recurrence_count: 0 }),
      ev({ id: '4', series_id: null }),
    ]
    expect(feedEvents(events).map((e) => e.id)).toEqual(['1', '2', '4'])
  })

  it('hasOccurrences → COUNT and UNTIL relative to the start', () => {
    const weekly = { recurrence_freq: 'weekly' }
    expect(hasOccurrences(ev({ ...weekly }))).toBe(true)
    expect(hasOccurrences(ev({ ...weekly, recurrence_count: 1 }))).toBe(true)
    expect(hasOccurrences(ev({ ...weekly, recurrence_count: 0 }))).toBe(false)
    // UNTIL exactly at the start still includes the first occurrence.
    expect(
      hasOccurrences(ev({ ...weekly, recurrence_until: '2026-06-18T14:00:00Z' })),
    ).toBe(true)
    // What truncating at the first occurrence writes: 1ms before the start.
    expect(
      hasOccurrences(ev({ ...weekly, recurrence_until: '2026-06-18T13:59:59.999Z' })),
    ).toBe(false)
    // One-off rows have no rule to be empty.
    expect(hasOccurrences(ev({ recurrence_count: 0 }))).toBe(true)
  })
})

describe('UTF-8 escaping in VEVENT', () => {
  it('escapes special chars in SUMMARY/DESCRIPTION/LOCATION', () => {
    const cal = parseIcs(
      wrap(
        buildVEvent(
          ev({
            title: 'Dinner, 7pm; sharp',
            description: 'Bring\nwine',
            location_text: 'Home; back yard',
          }),
          DTSTAMP,
          false,
        ),
      ),
    )
    const v = cal.children[0]
    expect(getProp(v, 'SUMMARY')?.value).toBe('Dinner\\, 7pm\\; sharp')
    expect(getProp(v, 'DESCRIPTION')?.value).toBe('Bring\\nwine')
    expect(getProp(v, 'LOCATION')?.value).toBe('Home\\; back yard')
  })
})

describe('RFC 5545 strict formatting', () => {
  it('joins every line with CRLF and ends each physical line ≤75 chars', () => {
    const longTitle = 'Z'.repeat(300)
    const text = buildVCalendar({
      calName: 'Nook — ' + 'Y'.repeat(120),
      events: [
        ev({ id: '11111111-1111-1111-1111-111111111111', title: longTitle }),
        ev({
          id: '22222222-2222-2222-2222-222222222222',
          title: 'Short',
          description: 'A'.repeat(200),
        }),
      ],
      dtstamp: DTSTAMP,
      alarm: true,
    })
    const physical = text.split('\r\n')
    expect(text.includes('\r\n')).toBe(true)
    expect(physical.length).toBeGreaterThan(1)
    for (const line of physical) {
      expect(line.includes('\n')).toBe(false)
      expect(line.includes('\r')).toBe(false)
      expect(line.length).toBeLessThanOrEqual(75)
    }
  })

  it('emits strict UTC YYYYMMDDTHHMMSSZ for DTSTART/DTEND/DTSTAMP on timed events', () => {
    const cal = parseIcs(
      wrap(
        buildVEvent(
          ev({ starts_at: '2026-06-18T14:00:00Z', ends_at: '2026-06-18T15:30:00Z' }),
          DTSTAMP,
          false,
        ),
      ),
    )
    const v = cal.children[0]
    const utc = /^\d{8}T\d{6}Z$/
    expect(getProp(v, 'DTSTART')?.value).toMatch(utc)
    expect(getProp(v, 'DTEND')?.value).toMatch(utc)
    expect(getProp(v, 'DTSTAMP')?.value).toMatch(utc)
  })

  it('emits a unique UID per VEVENT even when events share a series_id', () => {
    const text = buildVCalendar({
      calName: 'Nook',
      events: [
        ev({ id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', series_id: null }),
        ev({ id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', series_id: 's1' }),
        ev({ id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', series_id: 's2' }),
      ],
      dtstamp: DTSTAMP,
      alarm: false,
    })
    const cal = parseIcs(text)
    const uids = getChildren(cal, 'VEVENT').map((v) => getProp(v, 'UID')?.value)
    expect(uids).toEqual([
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa@ournook.lovable.app',
      'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb@ournook.lovable.app',
      'cccccccc-cccc-cccc-cccc-cccccccccccc@ournook.lovable.app',
    ])
    expect(new Set(uids).size).toBe(3)
  })
})

describe('time zones', () => {
  it('toIcsLocal converts to wall-clock time, across DST', () => {
    expect(toIcsLocal('2026-06-18T14:00:00Z', 'America/New_York')).toBe('20260618T100000')
    expect(toIcsLocal('2026-12-18T14:00:00Z', 'America/New_York')).toBe('20261218T090000')
    expect(toIcsLocal('2026-06-18T14:00:00Z', 'Asia/Kolkata')).toBe('20260618T193000')
    expect(toIcsLocal('2026-06-18T00:30:00Z', 'Europe/London')).toBe('20260618T013000')
  })

  it('isValidTimeZone rejects junk', () => {
    expect(isValidTimeZone('Europe/Paris')).toBe(true)
    expect(isValidTimeZone('Not/AZone')).toBe(false)
    expect(isValidTimeZone(null)).toBe(false)
  })

  it('recurring timed event with a zone → TZID local DTSTART/DTEND, UNTIL stays UTC', () => {
    const cal = parseIcs(
      wrap(
        buildVEvent(
          ev({ recurrence_freq: 'weekly', recurrence_until: '2026-12-31T00:00:00Z' }),
          DTSTAMP,
          false,
          'Europe/Paris',
        ),
      ),
    )
    const v = cal.children[0]
    expect(getProp(v, 'DTSTART')?.params.TZID).toBe('Europe/Paris')
    expect(getProp(v, 'DTSTART')?.value).toBe('20260618T160000')
    expect(getProp(v, 'DTEND')?.value).toBe('20260618T173000')
    expect(getProp(v, 'RRULE')?.value).toBe('FREQ=WEEKLY;UNTIL=20261231T000000Z')
  })

  it('one-off timed event keeps UTC even with a zone', () => {
    const cal = parseIcs(wrap(buildVEvent(ev(), DTSTAMP, false, 'Europe/Paris')))
    const start = getProp(cal.children[0], 'DTSTART')!
    expect(start.params.TZID).toBeUndefined()
    expect(start.value).toBe('20260618T140000Z')
  })

  it('invalid zone falls back to UTC', () => {
    const cal = parseIcs(
      wrap(buildVEvent(ev({ recurrence_freq: 'daily' }), DTSTAMP, false, 'Bogus/Zone')),
    )
    expect(getProp(cal.children[0], 'DTSTART')?.value).toBe('20260618T140000Z')
  })

  it('buildVCalendar emits X-WR-TIMEZONE and uses per-unit zones for TZID', () => {
    const text = buildVCalendar({
      calName: 'Nook',
      events: [ev({ id: 'a', unit_id: 'u2', recurrence_freq: 'weekly' })],
      dtstamp: DTSTAMP,
      alarm: false,
      timeZone: 'Europe/Paris',
      unitTimeZones: { u2: 'Asia/Tokyo' },
    })
    const cal = parseIcs(text)
    expect(getProp(cal, 'X-WR-TIMEZONE')?.value).toBe('Europe/Paris')
    expect(getProp(cal.children[0], 'DTSTART')?.params.TZID).toBe('Asia/Tokyo')
  })

  it('pickCalendarTimeZone picks the most common valid zone', () => {
    expect(pickCalendarTimeZone(['Asia/Tokyo', 'Europe/Paris', 'Europe/Paris'])).toBe('Europe/Paris')
    expect(pickCalendarTimeZone(['Bogus/Zone'])).toBeNull()
    expect(pickCalendarTimeZone([])).toBeNull()
  })
})

// Rows the app writes when one occurrence of a weekly 7pm series
// (Europe/London, from Mon 2026-06-01, 6 times) is edited or deleted.
describe('edited and deleted occurrences of a repeating event', () => {
  const TZ = 'Europe/London'
  const base = {
    unit_id: 'u1',
    title: 'Dinner',
    series_id: 'series-1',
    recurrence_freq: 'weekly',
    recurrence_interval: 1,
  }
  // The original row, truncated before occurrence #3 (2026-06-15).
  const head = ev({
    ...base,
    id: 'head',
    starts_at: '2026-06-01T18:00:00Z',
    ends_at: '2026-06-01T19:00:00Z',
    recurrence_count: 2,
  })
  // The rule restarted at occurrence #4.
  const tail = ev({
    ...base,
    id: 'tail',
    starts_at: '2026-06-22T18:00:00Z',
    ends_at: '2026-06-22T19:00:00Z',
    recurrence_count: 3,
  })
  // Occurrence #3, moved to 8pm.
  const override = ev({
    ...base,
    id: 'override',
    title: 'Dinner (late)',
    starts_at: '2026-06-15T19:00:00Z',
    ends_at: '2026-06-15T20:00:00Z',
    recurrence_freq: null,
  })

  const build = (events: EventRow[]) =>
    parseIcs(
      buildVCalendar({
        calName: 'Nook',
        events: feedEvents(events),
        dtstamp: DTSTAMP,
        alarm: false,
        timeZone: TZ,
      }),
    )
  const summarize = (cal: ReturnType<typeof parseIcs>) =>
    getChildren(cal, 'VEVENT').map((v) => ({
      uid: getProp(v, 'UID')?.value,
      start: getProp(v, 'DTSTART')?.value,
      rrule: getProp(v, 'RRULE')?.value,
    }))

  it('"this" edit → head, the edited one-off and the restarted tail all appear', () => {
    expect(summarize(build([head, override, tail]))).toEqual([
      { uid: 'head@ournook.lovable.app', start: '20260601T190000', rrule: 'FREQ=WEEKLY;COUNT=2' },
      { uid: 'override@ournook.lovable.app', start: '20260615T190000Z', rrule: undefined },
      { uid: 'tail@ournook.lovable.app', start: '20260622T190000', rrule: 'FREQ=WEEKLY;COUNT=3' },
    ])
  })

  it('"this" delete → head and tail appear with a gap, nothing for the deleted date', () => {
    const out = summarize(build([head, tail]))
    expect(out.map((v) => v.uid)).toEqual([
      'head@ournook.lovable.app',
      'tail@ournook.lovable.app',
    ])
    expect(out.some((v) => v.start?.startsWith('20260615'))).toBe(false)
  })

  it('"this and future" edit → head plus a new segment with the new rule', () => {
    const future = ev({
      ...base,
      id: 'future',
      starts_at: '2026-06-15T17:30:00Z',
      ends_at: '2026-06-15T18:30:00Z',
      recurrence_interval: 2,
      recurrence_count: 4,
    })
    expect(summarize(build([head, future]))).toEqual([
      { uid: 'head@ournook.lovable.app', start: '20260601T190000', rrule: 'FREQ=WEEKLY;COUNT=2' },
      { uid: 'future@ournook.lovable.app', start: '20260615T183000', rrule: 'FREQ=WEEKLY;INTERVAL=2;COUNT=4' },
    ])
  })

  it('editing the first occurrence → the emptied original row is left out', () => {
    const emptied = ev({ ...head, recurrence_count: 0 })
    const first = ev({ ...override, id: 'first', starts_at: '2026-06-01T19:00:00Z', ends_at: '2026-06-01T20:00:00Z' })
    const rest = ev({ ...tail, id: 'rest', starts_at: '2026-06-08T18:00:00Z', ends_at: '2026-06-08T19:00:00Z', recurrence_count: 5 })
    expect(summarize(build([emptied, first, rest])).map((v) => v.uid)).toEqual([
      'first@ournook.lovable.app',
      'rest@ournook.lovable.app',
    ])
  })

  it('until-based series truncated at an occurrence → UNTIL stops just before it', () => {
    const untilHead = ev({
      ...head,
      recurrence_count: null,
      recurrence_until: '2026-06-15T17:59:59.999Z',
    })
    const [v] = summarize(build([untilHead]))
    expect(v.rrule).toBe('FREQ=WEEKLY;UNTIL=20260615T175959Z')
  })
})
