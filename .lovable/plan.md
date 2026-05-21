## Why the owner sees "You're invited to a unit"

The home page query on `unit_invites` has no `email` filter:

```ts
supabase.from("unit_invites").select("id, unit_id, email").eq("status", "pending")
```

RLS allows a row through if **either** `is_unit_member(unit_id)` **or** the row's email matches the viewer's email. Since the owner is a member of every unit they created, every pending invite they generated (including the email-less link invites with `email = null`) comes back in that query — and the UI renders each one as "You're invited to a unit" with an Accept button.

That's a UI bug, not a security issue. Non-members still can't see these rows.

## Fix

Tighten the home-page query so the "Pending invitations" section only shows invites actually addressed to the signed-in user:

- Filter by `email = <current user's email>` (case-insensitive).
- This naturally excludes link-based invites (`email IS NULL`) and invites addressed to other people that the owner can technically read.

Concretely, in `src/routes/_authenticated.app.index.tsx`:

```ts
const { data: inv, error } = await supabase
  .from("unit_invites")
  .select("id, unit_id, email")
  .eq("status", "pending")
  .ilike("email", user.email);   // only invites for me
```

Also: don't show invites for units the user is already a member of (edge case if they were invited by email and then joined via a link). Filter those out client-side against the `units` query, or `.not("unit_id", "in", (...joined unit ids))`.

No schema or RLS changes — the existing RLS is correct; the query was just too broad.

## Files to touch

- `src/routes/_authenticated.app.index.tsx` — add the email filter (and optional already-a-member filter) to the `my-invites` query.

That's it.
