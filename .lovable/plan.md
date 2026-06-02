## Goal

On the authenticated landing page (`/app`), the "Your nooks" heading should read:

- **"Nook"** when the user belongs to exactly one nook.
- **"Nooks"** when the user belongs to more than one nook.

## Changes

**File: `src/routes/_authenticated.app.index.tsx**`

- Line 227: Replace the static `<h2>Your nooks</h2>` with a conditional string that checks `units.length`.
  - `units.length === 1` → `"Nook"`
  - `units.length > 1`  → `"Nooks"`

## Technical notes

- The `units` array is already in scope (fetched via the `my-units` query on line 34).
- No database, routing, or dependency changes required.