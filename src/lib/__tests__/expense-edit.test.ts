import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { SERIES_SCOPE, isLastShowingOfRepeat, saveExpenseEdit, type ExpenseBefore } from '../expense-edit'

// Records every call the save makes, and answers like Supabase would.
function fakeClient(opts: { rpcError?: string } = {}) {
  const calls: unknown[][] = []
  const done = { error: null }
  const from = (table: string) => ({
    update: (row: unknown) => ({ eq: (col: string, val: string) => { calls.push(['update', table, row, col, val]); return Promise.resolve(done) } }),
    delete: () => ({ eq: (col: string, val: string) => { calls.push(['delete', table, col, val]); return Promise.resolve(done) } }),
    insert: (rows: unknown) => { calls.push(['insert', table, rows]); return Promise.resolve(done) },
  })
  const rpc = (fn: string, args: unknown) => {
    calls.push(['rpc', fn, args])
    if (fn === 'edit_expense_series') {
      return Promise.resolve(opts.rpcError
        ? { data: null, error: { message: opts.rpcError } }
        : { data: 'undo-1', error: null })
    }
    return Promise.resolve({ data: null, error: null })
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { client: { from, rpc } as any, calls }
}

const expense: ExpenseBefore = {
  id: 'e1', description: 'Rent', amount: 1000, currency: 'INR', category: 'Utilities',
  paid_by: 'u1', expense_date: '2026-07-31T04:30:00Z',
  expense_splits: [{ user_id: 'u1', percentage: 100 }],
}
const fields = { description: 'Rent', amount: 1200, currency: 'INR', category: 'Utilities', paid_by: 'u1' }
const splits = [{ user_id: 'u1', percentage: 50 }, { user_id: 'u2', percentage: 50 }]
const rule = { freq: 'monthly' as const, interval: 1, count: null, until: null }
const base = { unitId: 'unit', expense, fields, expenseDate: '2026-07-31T04:30:00Z', splits, rule }

describe('saveExpenseEdit', () => {
  for (const scope of ['future', 'all'] as const) {
    it(`saves "${scope}" through the series function in one call`, async () => {
      const { client, calls } = fakeClient()
      const res = await saveExpenseEdit(client, { ...base, scope })
      expect(res.error).toBeNull()
      expect(calls).toEqual([['rpc', 'edit_expense_series', {
        _expense_id: 'e1', _scope: SERIES_SCOPE[scope], _fields: fields, _splits: splits, _rule: rule,
        _expense_date: '2026-07-31T04:30:00Z',
      }]])

      await res.undo!()
      expect(calls[1]).toEqual(['rpc', 'undo_expense_edit', { _undo: 'undo-1' }])
    })
  }

  it('saves "this" on the one expense and its splits', async () => {
    const { client, calls } = fakeClient()
    const res = await saveExpenseEdit(client, { ...base, scope: 'this' })
    expect(res.error).toBeNull()
    expect(calls).toEqual([
      ['update', 'expenses', { ...fields, expense_date: '2026-07-31T04:30:00Z' }, 'id', 'e1'],
      ['delete', 'expense_splits', 'expense_id', 'e1'],
      ['insert', 'expense_splits', [
        { expense_id: 'e1', unit_id: 'unit', user_id: 'u1', percentage: 50 },
        { expense_id: 'e1', unit_id: 'unit', user_id: 'u2', percentage: 50 },
      ]],
    ])
  })

  it('undoes "this" by writing back the old values', async () => {
    const { client, calls } = fakeClient()
    const res = await saveExpenseEdit(client, { ...base, scope: 'this' })
    calls.length = 0
    await res.undo!()
    expect(calls[0]).toEqual(['update', 'expenses', {
      description: 'Rent', amount: 1000, currency: 'INR', category: 'Utilities', paid_by: 'u1',
      expense_date: '2026-07-31T04:30:00Z',
    }, 'id', 'e1'])
    expect(calls[2]).toEqual(['insert', 'expense_splits', [
      { expense_id: 'e1', unit_id: 'unit', user_id: 'u1', percentage: 100 },
    ]])
  })

  it('passes the database error back and offers no undo', async () => {
    const { client } = fakeClient({ rpcError: 'Could not find the function' })
    const res = await saveExpenseEdit(client, { ...base, scope: 'all' })
    expect(res.error?.message).toBe('Could not find the function')
    expect(res.undo).toBeUndefined()
  })
})

describe('SERIES_SCOPE', () => {
  it('sends "following" for "This and following" and "all" for "All occurrences"', () => {
    expect(SERIES_SCOPE).toEqual({ future: 'following', all: 'all' })
  })

  it('only sends scopes that edit_expense_series accepts', () => {
    const sql = readFileSync(
      path.resolve(__dirname, '../../../supabase/migrations/20261025100000_edit_recurring_expense.sql'),
      'utf8',
    )
    const accepted = sql.match(/_scope NOT IN \(([^)]*)\)/)![1].match(/'([^']+)'/g)!.map((s) => s.slice(1, -1))
    expect(accepted.sort()).toEqual(Object.values(SERIES_SCOPE).sort())
  })
})

describe('isLastShowingOfRepeat', () => {
  const tpl = { id: 't', series_id: 's', is_template: true }
  const a = { id: 'a', series_id: 's', is_template: false }
  const b = { id: 'b', series_id: 's', is_template: false }

  it('is true for the only expense of a repeat that is still going', () => {
    expect(isLastShowingOfRepeat([tpl, a], a)).toBe(true)
  })

  it('is false when other expenses of the repeat are showing', () => {
    expect(isLastShowingOfRepeat([tpl, a, b], a)).toBe(false)
  })

  it('is false once the repeat itself has been stopped', () => {
    expect(isLastShowingOfRepeat([a], a)).toBe(false)
  })

  it('ignores other repeats and one-off expenses', () => {
    const other = { id: 'o', series_id: 'x', is_template: false }
    expect(isLastShowingOfRepeat([tpl, a, other], a)).toBe(true)
    expect(isLastShowingOfRepeat([other], { id: 'o', series_id: null })).toBe(false)
  })
})
