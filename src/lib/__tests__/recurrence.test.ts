import { afterEach, describe, expect, it } from 'vitest'
import { needsScopeChoice, sameRecurrence, toDateInputValue } from '../recurrence'

describe('needsScopeChoice', () => {
  it('asks for a repeating row in a series', () => {
    expect(needsScopeChoice({ series_id: 's1', recurrence_freq: 'weekly' })).toBe(true)
  })

  it('saves an occurrence already edited on its own directly', () => {
    expect(needsScopeChoice({ series_id: 's1', recurrence_freq: null })).toBe(false)
  })

  it('saves a plain one-off event directly', () => {
    expect(needsScopeChoice({ series_id: null, recurrence_freq: null })).toBe(false)
  })
})

describe('toDateInputValue', () => {
  const tz = process.env.TZ
  afterEach(() => { process.env.TZ = tz })

  it('shows the picked end date west of UTC', () => {
    process.env.TZ = 'America/New_York'
    const saved = new Date('2026-12-31T23:59:59').toISOString()
    expect(saved.slice(0, 10)).toBe('2027-01-01')
    expect(toDateInputValue(saved)).toBe('2026-12-31')
  })

  it('shows the picked end date east of UTC', () => {
    process.env.TZ = 'Asia/Kolkata'
    expect(toDateInputValue(new Date('2026-12-31T23:59:59').toISOString())).toBe('2026-12-31')
  })

  it('is empty when there is no end date', () => {
    expect(toDateInputValue(null)).toBe('')
  })
})

describe('sameRecurrence', () => {
  const monthly = { freq: 'monthly' as const, interval: 1, count: null, until: '2027-01-01T04:59:59+00:00' }

  it('treats the same end date in another format as unchanged', () => {
    expect(sameRecurrence(monthly, { ...monthly, until: '2027-01-01T04:59:59.000Z' })).toBe(true)
  })

  it('sees a new frequency, interval, count or end date', () => {
    expect(sameRecurrence(monthly, { ...monthly, freq: 'weekly' })).toBe(false)
    expect(sameRecurrence(monthly, { ...monthly, interval: 2 })).toBe(false)
    expect(sameRecurrence(monthly, { ...monthly, count: 3, until: null })).toBe(false)
    expect(sameRecurrence(monthly, { ...monthly, until: '2027-02-01T04:59:59Z' })).toBe(false)
  })

  it('sees turning the repeat off', () => {
    expect(sameRecurrence(monthly, { ...monthly, freq: null })).toBe(false)
  })

  it('ignores leftover settings when neither repeats', () => {
    expect(sameRecurrence({ ...monthly, freq: null }, { freq: null, interval: 3, count: 2, until: null })).toBe(true)
  })
})
