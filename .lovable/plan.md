## Summary
Update the split-percentage validation message in both the Add and Edit expense dialogs to show how much is remaining or over instead of just the raw total.

## Current behavior
Both dialogs show: `Total: X% (must equal 100)` when the split total is off.

## Desired behavior
- When total < 100: `Total: (100 - X)% left (must equal 100)`
- When total > 100: `Total: (X - 100)% over (must equal 100)`
- When total == 100 (within tolerance): `Total: 100.00%` (no extra text)

## Files to change
1. `src/components/edit-expense-dialog.tsx` — line ~198-199
2. `src/routes/_authenticated.app.u.$unitId.expenses.tsx` — line ~551-552

No new dependencies, no DB changes, no functional changes — purely a copy/formatting update.