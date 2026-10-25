import { afterEach, describe, expect, it } from 'vitest'
import { needsScopeChoice, toDateInputValue } from '../recurrence'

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
