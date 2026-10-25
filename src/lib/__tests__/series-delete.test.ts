import { describe, expect, it } from 'vitest'
import { planDeleteFrom, planDeleteOneOff, type SeriesRow } from '../series-delete'

function row(overrides: Partial<SeriesRow> & { id: string }): SeriesRow {
  return {
    starts_at: '2026-06-01T18:00:00Z',
    recurrence_freq: 'weekly',
    recurrence_interval: 1,
    recurrence_count: null,
    recurrence_until: null,
    ...overrides,
  }
}

// What the app stores after editing occurrence #3 (2026-06-15) of a weekly
// series of 6 with "this event": head (#1-#2), one-off (#3), tail (#4-#6).
const head = row({ id: 'head', recurrence_count: 2 })
const oneOff = row({ id: 'one-off', starts_at: '2026-06-15T19:00:00Z', recurrence_freq: null })
const tail = row({ id: 'tail', starts_at: '2026-06-22T18:00:00Z', recurrence_count: 3 })
const series = [head, oneOff, tail]

describe('planDeleteOneOff', () => {
  it('deletes the edited occurrence row itself', () => {
    expect(planDeleteOneOff(oneOff)).toEqual({ softDelete: ['one-off'], truncate: [] })
  })
})

describe('planDeleteFrom ("this and following")', () => {
  it('from the edited one-off → it and the later tail go, head untouched', () => {
    expect(planDeleteFrom(series, new Date(oneOff.starts_at))).toEqual({
      softDelete: ['one-off', 'tail'],
      truncate: [],
    })
  })

  it('from occurrence #2 of the head → head cut to 1, one-off and tail go', () => {
    expect(planDeleteFrom(series, new Date('2026-06-08T18:00:00Z'))).toEqual({
      softDelete: ['one-off', 'tail'],
      truncate: [{ id: 'head', patch: { recurrence_count: 1, recurrence_until: null } }],
    })
  })

  it('from the first occurrence → every row goes, nothing left empty', () => {
    expect(planDeleteFrom(series, new Date(head.starts_at))).toEqual({
      softDelete: ['head', 'one-off', 'tail'],
      truncate: [],
    })
  })

  it('from inside the tail → earlier rows untouched, tail cut short', () => {
    expect(planDeleteFrom(series, new Date('2026-06-29T18:00:00Z'))).toEqual({
      softDelete: [],
      truncate: [{ id: 'tail', patch: { recurrence_count: 1, recurrence_until: null } }],
    })
  })

  it('until-based rule → UNTIL set just before the cutoff occurrence', () => {
    const open = row({ id: 'open', recurrence_until: '2026-12-31T00:00:00Z' })
    expect(planDeleteFrom([open], new Date('2026-06-15T18:00:00Z'))).toEqual({
      softDelete: [],
      truncate: [
        { id: 'open', patch: { recurrence_count: null, recurrence_until: '2026-06-15T17:59:59.999Z' } },
      ],
    })
  })

  it('rows that already end before the cutoff are left alone', () => {
    const ended = row({ id: 'ended', recurrence_until: '2026-06-10T00:00:00Z' })
    const once = row({ id: 'once', starts_at: '2026-05-01T18:00:00Z', recurrence_freq: null })
    expect(planDeleteFrom([ended, once], new Date('2026-06-15T18:00:00Z'))).toEqual({
      softDelete: [],
      truncate: [],
    })
  })
})
