## Add visible delete (X) button to list items

### Goal
Replace the hover-only trash icon on list items with a permanently visible X button aligned to the right, matching Google Keep's pattern.

### Changes

#### `src/routes/_authenticated.app.u.$unitId.lists.tsx`

1. **Active list items (`ListItemRow`)**
   - Replace the `Trash2` icon with `X` (from lucide-react).
   - Remove `opacity-0 group-hover:opacity-100` classes so the button is always visible.
   - Keep the `variant="ghost" size="icon"` styling; ensure it stays right-aligned within the flex row.

2. **Completed list items (`CompletedListGroup`)**
   - Apply the same change: swap `Trash2` for `X`, remove hover-only opacity, keep right alignment.

### No other changes needed

- The existing `onRemove` handler and soft-delete RPC already work correctly.
- No database, schema, routing, or dependency changes required.
