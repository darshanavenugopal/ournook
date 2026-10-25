import { describe, expect, it } from 'vitest'
import { needsScopeChoice } from '../recurrence'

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
