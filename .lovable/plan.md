## Goal
Inside the **Completed** section, make each list group individually collapsible — mirroring the open `ListCard` behavior above (chevron + list icon + title + count, click header to expand/collapse).

## Scope
- File: `src/routes/_authenticated.app.u.$unitId.lists.tsx` only.
- No DB changes, no new queries, no new dependencies.

## Changes
1. Extract the per-list group inside `CompletedSection` into a small `CompletedListGroup` subcomponent that holds its own `open` state (default **collapsed**, matching the parent Completed section's "everything tucked away" feel).
2. Replace the current static group header with a button row styled like `ListCard`'s header: `ChevronDown`/`ChevronRight` + list `Icon` + title + `· kind` + `(N)` count.
3. Render the checked items list only when `open` is true; keep existing uncheck / delete handlers unchanged.
4. Keep the outer Completed `Collapsible` exactly as-is (still defaults closed; opening it reveals the per-list collapsibles, all collapsed).

## Out of scope
- No persisted open/closed state.
- No bulk "expand all" control.
- No changes to the open `ListCard` above or any other page.
