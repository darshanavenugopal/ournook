import { describe, expect, it } from 'vitest'
import { expandOccurrences, type Recurrence } from '../recurrence'
import {
  planEditAll,
  planEditFuture,
  planEditThis,
  restartAfter,
  type EventValues,
  type NewEventRow,
  type SeriesEditPlan,
  type SeriesEventRow,
} from '../series-edit'

function row(overrides: Partial<SeriesEventRow> & { id: string }): SeriesEventRow {
  return {
    starts_at: '2026-06-01T18:00:00.000Z',
    ends_at: '2026-06-01T19:00:00.000Z',
    series_id: 's1',
    title: 'Dinner',
    description: null,
    location_text: null,
    location_place_id: null,
    location_lat: null,
    location_lng: null,
    all_day: false,
    recurrence_freq: 'weekly',
    recurrence_interval: 1,
    recurrence_count: null,
    recurrence_until: null,
    ...overrides,
  }
}

const ruleOf = (r: Pick<SeriesEventRow, 'recurrence_freq' | 'recurrence_interval' | 'recurrence_count' | 'recurrence_until'>): Recurrence => ({
  freq: r.recurrence_freq as Recurrence['freq'],
  interval: r.recurrence_interval,
  count: r.recurrence_count,
  until: r.recurrence_until,
})

function values(r: SeriesEventRow, overrides: Partial<EventValues> = {}): EventValues {
  return {
    title: r.title,
    description: r.description,
    location_text: r.location_text,
    location_place_id: r.location_place_id,
    location_lat: r.location_lat,
    location_lng: r.location_lng,
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    recurrence: ruleOf(r),
    ...overrides,
  }
}

/** Apply a plan to rows, the way the calendar page does against the database. */
function apply(rows: SeriesEventRow[], plan: SeriesEditPlan): SeriesEventRow[] {
  const out = rows
    .filter((r) => !plan.softDelete.includes(r.id))
    .map((r) => {
      const u = plan.update.find((x) => x.id === r.id)
      return u ? { ...r, ...u.patch } : r
    })
  plan.insert.forEach((r: NewEventRow, i) => out.push({ ...r, id: `new-${i}` }))
  return out
}

/** Every occurrence the app would show, as ISO start times, in order. */
function shown(rows: SeriesEventRow[]): string[] {
  const from = new Date('2026-01-01T00:00:00Z')
  const to = new Date('2027-12-31T00:00:00Z')
  return rows
    .flatMap((r) =>
      expandOccurrences(new Date(r.starts_at), new Date(r.ends_at), ruleOf(r), from, to).map((o) =>
        o.start.toISOString(),
      ),
    )
    .sort()
}

/** Start of the nth Monday of the series (1 June 2026 is n = 1), at `time` UTC. */
function week(n: number, time = '18:00'): string {
  const d = new Date(`2026-06-01T${time}:00.000Z`)
  d.setUTCDate(d.getUTCDate() + 7 * (n - 1))
  return d.toISOString()
}

// A weekly dinner, 6 times from Mon 1 June.
const six = row({ id: 'six', recurrence_count: 6 })

// What is stored after moving occurrence #3 to 19:00 with "this event":
// head (#1-#2), one-off (#3), tail (#4-#6).
const head = row({ id: 'head', recurrence_count: 2 })
const oneOff = row({
  id: 'one-off',
  starts_at: week(3, '19:00'),
  ends_at: week(3, '20:00'),
  recurrence_freq: null,
})
const tail = row({ id: 'tail', starts_at: week(4), ends_at: week(4, '19:00'), recurrence_count: 3 })
const split = [head, oneOff, tail]

describe('planEditThis', () => {
  it('moves one occurrence and keeps every other date once', () => {
    const occ = { index: 2, start: new Date(week(3)) }
    const plan = planEditThis(six, occ, values(six, { starts_at: week(3, '19:00'), ends_at: week(3, '20:00') }))
    expect(shown(apply([six], plan))).toEqual([
      week(1), week(2), week(3, '19:00'), week(4), week(5), week(6),
    ])
  })

  it('editing an already-edited occurrence changes that row instead of adding a copy', () => {
    const occ = { index: 0, start: new Date(oneOff.starts_at) }
    const plan = planEditThis(oneOff, occ, values(oneOff, { title: 'Dinner at Sam’s' }))
    expect(plan.insert).toEqual([])
    expect(plan.softDelete).toEqual([])
    expect(plan.update).toEqual([
      { id: 'one-off', patch: expect.objectContaining({ title: 'Dinner at Sam’s', starts_at: oneOff.starts_at }) },
    ])
    expect(shown(apply(split, plan))).toEqual([
      week(1), week(2), week(3, '19:00'), week(4), week(5), week(6),
    ])
  })

  it('editing the last occurrence does not add one after the series ends', () => {
    const occ = { index: 5, start: new Date(week(6)) }
    const plan = planEditThis(six, occ, values(six, { title: 'Last dinner', starts_at: week(6), ends_at: week(6, '19:00') }))
    expect(shown(apply([six], plan))).toEqual([week(1), week(2), week(3), week(4), week(5), week(6)])
  })

  it('editing the last occurrence of an until-rule series does not add one after it', () => {
    const until = row({ id: 'until', recurrence_until: '2026-06-15T23:59:00Z' })
    const occ = { index: 2, start: new Date(week(3)) }
    const plan = planEditThis(until, occ, values(until, { title: 'Last', starts_at: week(3), ends_at: week(3, '19:00') }))
    expect(shown(apply([until], plan))).toEqual([week(1), week(2), week(3)])
  })
})

describe('restartAfter', () => {
  it('carries the remaining count', () => {
    expect(restartAfter(six, { index: 1, start: new Date(week(2)) })).toMatchObject({
      starts_at: week(3),
      ends_at: week(3, '19:00'),
      recurrence_count: 4,
      recurrence_until: null,
      series_id: 's1',
    })
  })

  it('carries an until date', () => {
    const until = row({ id: 'until', recurrence_until: '2026-07-01T00:00:00.000Z' })
    expect(restartAfter(until, { index: 0, start: new Date(week(1)) })).toMatchObject({
      starts_at: week(2),
      recurrence_count: null,
      recurrence_until: '2026-07-01T00:00:00.000Z',
    })
  })

  it('returns null after the last occurrence', () => {
    expect(restartAfter(six, { index: 5, start: new Date(week(6)) })).toBeNull()
    expect(restartAfter(oneOff, { index: 0, start: new Date(oneOff.starts_at) })).toBeNull()
  })
})

describe('planEditFuture ("this and following")', () => {
  it('replaces earlier edits from that date on instead of showing both', () => {
    // Move #2 onwards to 20:00. The one-off (#3) and tail (#4-#6) used to stay
    // alongside the new rows, so those dates showed twice.
    const occ = { index: 1, start: new Date(week(2)) }
    const plan = planEditFuture(split, head, occ, values(head, { starts_at: week(2, '20:00'), ends_at: week(2, '21:00') }))
    expect(plan.softDelete.sort()).toEqual(['one-off', 'tail'])
    expect(shown(apply(split, plan))).toEqual([
      week(1), week(2, '20:00'), week(3, '20:00'), week(4, '20:00'), week(5, '20:00'), week(6, '20:00'),
    ])
  })

  it('keeps the series end when the form leaves it alone', () => {
    const occ = { index: 3, start: new Date(week(4)) }
    const plan = planEditFuture([six], six, occ, values(six, { title: 'Late dinner', starts_at: week(4, '21:00'), ends_at: week(4, '22:00') }))
    expect(shown(apply([six], plan))).toEqual([
      week(1), week(2), week(3), week(4, '21:00'), week(5, '21:00'), week(6, '21:00'),
    ])
    expect(plan.insert[0]).toMatchObject({ title: 'Late dinner', recurrence_count: 3, recurrence_until: null })
  })

  it('uses a new end when the form changes it', () => {
    const occ = { index: 3, start: new Date(week(4)) }
    const v = values(six, { starts_at: week(4), ends_at: week(4, '19:00'), recurrence: { ...ruleOf(six), count: 1 } })
    expect(shown(apply([six], planEditFuture([six], six, occ, v)))).toEqual([week(1), week(2), week(3), week(4)])
  })

  it('from the first occurrence replaces the series without a leftover row', () => {
    const occ = { index: 0, start: new Date(week(1)) }
    const plan = planEditFuture([six], six, occ, values(six, { title: 'Supper' }))
    expect(plan.softDelete).toEqual(['six'])
    expect(apply([six], plan).map((r) => r.title)).toEqual(['Supper'])
    expect(shown(apply([six], plan))).toHaveLength(6)
  })

  it('on an edited occurrence that still does not repeat, carries changed details to later rows', () => {
    const occ = { index: 0, start: new Date(oneOff.starts_at) }
    const plan = planEditFuture(split, oneOff, occ, values(oneOff, { title: 'Supper' }))
    expect(plan.softDelete).toEqual([])
    expect(plan.insert).toEqual([])
    const after = apply(split, plan)
    expect(after.map((r) => [r.id, r.title])).toEqual([
      ['head', 'Dinner'], ['one-off', 'Supper'], ['tail', 'Supper'],
    ])
    expect(shown(after)).toEqual(shown(split))
  })
})

describe('planEditAll', () => {
  it('renames every row of a split series', () => {
    const occ = { index: 1, start: new Date(week(5)) }
    const plan = planEditAll(split, tail, occ, values(tail, { title: 'Supper', starts_at: week(5), ends_at: week(5, '19:00') }))
    expect(apply(split, plan).map((r) => r.title)).toEqual(['Supper', 'Supper', 'Supper'])
    expect(shown(apply(split, plan))).toEqual(shown(split))
  })

  it('moves the time of every repeating segment, keeping the edited one-off', () => {
    const occ = { index: 1, start: new Date(week(2)) }
    const plan = planEditAll(split, head, occ, values(head, { starts_at: week(2, '18:30'), ends_at: week(2, '19:30') }))
    expect(shown(apply(split, plan))).toEqual([
      week(1, '18:30'), week(2, '18:30'), week(3, '19:00'), week(4, '18:30'), week(5, '18:30'), week(6, '18:30'),
    ])
  })

  it('moves an until end with the segment so no occurrence is lost', () => {
    const h = row({ id: 'h', recurrence_until: '2026-06-15T17:59:59.999Z' })
    const t = row({ id: 't', starts_at: week(4), ends_at: week(4, '19:00'), recurrence_count: 2 })
    const occ = { index: 0, start: new Date(week(1)) }
    const plan = planEditAll([h, t], h, occ, values(h, { starts_at: week(1, '19:00'), ends_at: week(1, '20:00') }))
    expect(shown(apply([h, t], plan))).toEqual([
      week(1, '19:00'), week(2, '19:00'), week(4, '19:00'), week(5, '19:00'),
    ])
  })

  it('leaves times alone when only details change', () => {
    const occ = { index: 2, start: new Date(week(3)) }
    const plan = planEditAll([six], six, occ, values(six, { description: 'Bring dessert', starts_at: week(3), ends_at: week(3, '19:00') }))
    expect(plan.update).toEqual([
      { id: 'six', patch: expect.objectContaining({ description: 'Bring dessert', starts_at: six.starts_at, ends_at: six.ends_at }) },
    ])
  })
})

describe('new rows', () => {
  it('copy only event columns, not ids or timestamps from the database row', () => {
    const fromDb = { ...six, unit_id: 'u1', created_at: '2026-05-01T00:00:00Z', is_template: false } as SeriesEventRow
    const plan = planEditThis(fromDb, { index: 1, start: new Date(week(2)) }, values(six, { starts_at: week(2), ends_at: week(2, '19:00') }))
    for (const r of plan.insert) {
      expect(r).not.toHaveProperty('id')
      expect(r).not.toHaveProperty('created_at')
      expect(r).not.toHaveProperty('unit_id')
    }
  })
})
