The delete button on list items (both active and completed) in `src/routes/_authenticated.app.u.$unitId.lists.tsx` uses `variant="ghost"` with no explicit color classes, causing it to blend into the card background and appear hidden.

Plan:
1. Add explicit color classes (e.g., `text-muted-foreground hover:text-foreground`) to the item-level delete `<Button>` in `ListItemRow` so the `X` icon is clearly visible.
2. Apply the same fix to the completed items delete button in `CompletedListGroup`.