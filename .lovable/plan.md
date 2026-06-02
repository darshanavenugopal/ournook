## Goal
Let users edit the text of an existing list item by tapping it.

## Behavior
- Tapping the text of an open (unchecked) item turns it into an inline input pre-filled with the current content.
- Enter or blur saves; Escape cancels. Empty/unchanged input cancels without a DB write.
- Save uses `supabase.from("list_items").update({ content }).eq("id", item.id)`, then invalidates `["list-items", list.id]`. Errors via `toast.error`.
- The checkbox, "Task" convert button, and delete button stay clickable (the input is a sibling, not a wrapper).
- Completed items in `CompletedListGroup` remain read-only (they are crossed-out history). Out of scope unless requested.

## Implementation (single file: `src/routes/_authenticated.app.u.$unitId.lists.tsx`)
- Extract the row inside `ListCard`'s `items.filter(...).map(...)` into a small `ListItemRow` component (keeps per-row edit state isolated).
- State: `editing: boolean`, `draft: string`.
- Render: when not editing, a `<button>` wrapping the content span (full-width, left-aligned, same styling) that sets `editing=true` and seeds `draft`. When editing, render `<Input autoFocus>` with the existing handlers.
- Reuse the rename pattern already used for list titles (lines 264–276) for consistency.

No DB, schema, or routing changes.