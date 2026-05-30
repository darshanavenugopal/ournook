## Problem

In both the Add Expense and Edit Expense dialogs, the split-percentage validation text uses a middle-dot (`·`) to separate the total from the "left/over" message:

```
Total: 45.00% · 55.00% left (must equal 100)
```

Visually the dot blends in and looks confusing.

## Change

Swap the `·` for a pipe `|` with surrounding spaces in both dialogs. And move (must equal 100) ahead of the | separator.

```
Total: 45.00% (must equal 100) | 55.00% left
```

## Files

- `src/routes/_authenticated.app.u.$unitId.expenses.tsx` (add-expense dialog)
- `src/components/edit-expense-dialog.tsx` (edit-expense dialog)

## No other impact

Pure copy change. No logic, styles, or dependencies affected.