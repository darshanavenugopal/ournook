import { describe, expect, it } from 'vitest'
import {
  dayHeading,
  describeOccurrenceTime,
  groupByDay,
  selectListItems,
} from '../calendar-list'
import { expandOccurrences } from '../recurrence'

// Local-time dates, so the tests don't depend on the machine's time zone.
const d = (y: number, m: number, day: number, h = 0, min = 0) => new Date(y, m - 1, day, h, min)
const item = (title: string, start: Date) => ({ title, start })

const NOW = d(2026, 10, 25, 15, 0)
const HORIZON = d(2027, 4, 25)

describe('selectListItems', () => {
  const items = [
    item('last january', d(2025, 1, 1, 9)),
    item('next week', d(2026, 11, 1, 9)),
    item('this morning', d(2026, 10, 25, 8)),
    item('yesterday', d(2026, 10, 24, 20)),
    item('tonight', d(2026, 10, 25, 19)),
    item('beyond horizon', d(2027, 6, 1, 9)),
  ]

  it('upcoming starts at today, soonest first, and stops at the horizon', () => {
    const out = selectListItems(items, 'upcoming', NOW, HORIZON).map((i) => i.title)
    expect(out).toEqual(['this morning', 'tonight', 'next week'])
  })

  it('past holds everything before today, most recent first', () => {
    const out = selectListItems(items, 'past', NOW, HORIZON).map((i) => i.title)
    expect(out).toEqual(['yesterday', 'last january'])
  })

  it('does not mutate the input', () => {
    const copy = [...items]
    selectListItems(items, 'upcoming', NOW, HORIZON)
    expect(items).toEqual(copy)
  })
})

describe('groupByDay', () => {
  it('groups consecutive items by local day, in order', () => {
    const groups = groupByDay([
      item('a', d(2026, 10, 25, 8)),
      item('b', d(2026, 10, 25, 19)),
      item('c', d(2026, 10, 27, 9)),
    ])
    expect(groups.map((g) => [g.key, g.items.map((i) => i.title)])).toEqual([
      ['2026-10-25', ['a', 'b']],
      ['2026-10-27', ['c']],
    ])
    expect(groups[0].day).toEqual(d(2026, 10, 25))
  })

  it('returns nothing for no items', () => {
    expect(groupByDay([])).toEqual([])
  })
})

describe('repeating events in the list', () => {
  it('each occurrence keeps its own date', () => {
    // Weekly series that began last January.
    const occs = expandOccurrences(
      d(2025, 1, 6, 19),
      d(2025, 1, 6, 20),
      { freq: 'weekly', interval: 1, count: null, until: null },
      d(2025, 1, 1),
      d(2026, 12, 31),
    )
    const upcoming = selectListItems(occs, 'upcoming', NOW, HORIZON)
    // The first upcoming row is the next Monday, not the series' first date.
    expect(upcoming[0].start).toEqual(d(2026, 10, 26, 19))
    expect(dayHeading(upcoming[0].start, NOW)).toBe('Tomorrow · Mon 26-Oct-26')
    expect(describeOccurrenceTime(upcoming[0].start, upcoming[0].end, false)).toBe('7:00 PM → 8:00 PM')
  })
})

describe('describeOccurrenceTime', () => {
  it('shows the end date when an event runs past midnight', () => {
    expect(describeOccurrenceTime(d(2026, 10, 25, 22), d(2026, 10, 26, 1), false)).toBe(
      '10:00 PM → Mon 26-Oct, 1:00 AM',
    )
  })

  it('treats an all-day end at midnight as exclusive', () => {
    expect(describeOccurrenceTime(d(2026, 10, 25), d(2026, 10, 26), true)).toBe('All day')
    expect(describeOccurrenceTime(d(2026, 10, 25), d(2026, 10, 28), true)).toBe('All day → Tue 27-Oct')
  })
})

describe('dayHeading', () => {
  it('labels today, tomorrow and yesterday', () => {
    expect(dayHeading(d(2026, 10, 25), NOW)).toBe('Today · Sun 25-Oct-26')
    expect(dayHeading(d(2026, 10, 24), NOW)).toBe('Yesterday · Sat 24-Oct-26')
    expect(dayHeading(d(2026, 10, 30), NOW)).toBe('Fri 30-Oct-26')
  })
})
