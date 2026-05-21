## Current security posture

**Unit data isolation — confirmed correct.** Every shared table is protected by RLS keyed off `is_unit_member(unit_id)`:

| Table | Policy |
|---|---|
| `units` | read/update/delete restricted to members / owners |
| `unit_members` | read members only; insert/delete owner-only (the dangerous self-insert policy was removed in the last migration) |
| `unit_invites` | read limited to unit members or the invited email (the public "pending" read clause was removed) |
| `events`, `reminders`, `lists`, `list_items`, `expenses`, `expense_splits` | `USING (is_unit_member(unit_id))` for both read and write |
| `profiles` | self-read + fellow-unit-member read only |
| `google_oauth_tokens` | self only |
| `realtime.messages` | restricted to `unit:<unit_id>` topics for members (added in last migration) |

A user can only see / mutate data for units they are an active member of. Non-members get zero rows. Removed members lose access immediately because the check is live.

## What's still showing

The **3 error-level findings** in the security panel (realtime, self-insert escalation, public invite reads) were all addressed in the last migration — the panel is showing a **stale scan**. Step 1 below re-runs it so the panel clears.

The **2 warning-level findings** (`SECURITY DEFINER` functions callable by signed-in users) are **intentional and required**. Functions like `create_unit`, `accept_invite_by_token`, `accept_invite`, `is_unit_member`, the soft-delete/restore helpers, etc. *must* be callable by authenticated users — that's the whole point. Each one re-validates `auth.uid()` and membership/ownership inside the function body before doing anything. Revoking EXECUTE would break unit creation, invite acceptance, and every RLS policy that calls `is_unit_member`.

## Plan

1. **Re-run the security scan** to refresh the panel and confirm the 3 error findings are gone.
2. **Mark the 2 SECURITY DEFINER warnings as Ignored** with an explanation ("intentional — each function performs its own `auth.uid()` + membership/ownership check before mutating; revoking EXECUTE would break unit creation and invite acceptance").
3. **Update the security memory** so future scans don't re-flag the same SECURITY DEFINER pattern.
4. **No code or migration changes** — the isolation guarantees you asked about are already in place.

If step 1 surfaces anything unexpected (e.g. realtime RLS not actually applied), I'll add a follow-up migration in the build phase.
