import { describe, expect, it } from 'vitest'
import { scopeDialogText } from '../recurrence-scope-dialog'

describe('scopeDialogText', () => {
  it('confirms an edit with Save', () => {
    expect(scopeDialogText('edit')).toEqual({ title: 'Edit recurring item', confirm: 'Save' })
  })

  it('confirms a delete with Delete', () => {
    expect(scopeDialogText('delete')).toEqual({ title: 'Delete recurring item', confirm: 'Delete' })
  })
})
