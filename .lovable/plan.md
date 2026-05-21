# Fix password reset & add Account Settings

## Part 1 — Fix "Forgot password"

The frontend flow already calls `resetPasswordForEmail` with a redirect to `/reset-password`, and the `/reset-password` route exists. The most common reasons users don't get "next steps" are auth-config related, not code:

1. **Verify Supabase Auth redirect allow list** includes both `https://ournook.lovable.app/reset-password` and the preview URL `https://id-preview--…lovable.app/reset-password`. Without this, Supabase silently strips the `redirectTo` and the link sends users to the Site URL with no recovery token — so the reset form never appears.
2. **Verify Site URL** is set to `https://ournook.lovable.app`.
3. **Confirm auth emails are being sent.** Right now the project uses Supabase's default sender. If emails aren't arriving, scaffold Lovable auth email templates so password-reset emails go through the project's verified domain.

I'll inspect/fix the auth redirect config and confirm email delivery. If emails aren't reaching the inbox I'll set up branded auth email templates (one-time setup).

**Small UX polish in code:**
- In the sign-in tab, when the user clicks "Forgot password?" but the email field is empty, focus the email field instead of just showing a toast.
- After `resetPasswordForEmail` succeeds, show a clearer message: "If an account exists for that email, you'll get a reset link within a minute. Check spam too."
- On the `/reset-password` page, if the user lands there without a recovery session (e.g. expired link), show a friendly "Link expired — request a new reset email" with a button back to login, instead of the indefinite "Verifying recovery link…" spinner.

## Part 2 — Header: show name + Account Settings icon

In `src/routes/_authenticated.app.index.tsx` header (and the matching header in `src/routes/_authenticated.app.u.$unitId.tsx` if present), replace the plain email text with:

- The user's display name (fallback to email prefix if no name) — clickable, navigates to `/app/account`.
- A `Settings` (gear) icon button beside it, also linking to `/app/account`.
- Keep "Sign out" button.

Fetch the display name from the `profiles` table via the existing `useSessionUser` hook (extend it to also return `display_name`) or a small `useProfile` hook.

## Part 3 — Account Settings page

Create `src/routes/_authenticated.app.account.tsx` with three fields:

1. **Name** (editable). Saves via `update profiles set display_name=… where id=auth.uid()`. Inline "Edit / Save / Cancel" pattern.
2. **Email** (read-only, muted styling, no edit affordance). Pulled from session.
3. **Password** (masked, editable). Shows as `••••••••` with a "Change password" button. Clicking it expands an inline form:
   - New password (uses the existing `PasswordField` component with show/hide eye toggle)
   - Confirm new password
   - Validation: min 8 chars, must match confirm
   - On save: `supabase.auth.updateUser({ password })`
   - Toast on success/error, then collapse the form

Note on "View Password": Supabase never returns the current password (it's hashed) — no system can show an existing password. The standard, secure pattern is what we already have: a show/hide toggle while typing a *new* password. I'll make this clear in the UI copy ("Your current password can't be displayed. Set a new one below.").

A back arrow returns to `/app`.

## Technical details

- New route file: `src/routes/_authenticated.app.account.tsx` (TanStack flat naming, sits under the existing `_authenticated` layout — auth gate handled).
- Update `src/hooks/use-session-user.ts` to also fetch `profiles.display_name` (single query, cached), OR add a small `useProfile()` hook that wraps `useQuery`.
- Edit `src/routes/_authenticated.app.index.tsx` header block (lines 179–189) to use the new name + Settings icon link.
- Edit `src/routes/_authenticated.app.u.$unitId.tsx` similarly if it has a user-email header.
- Edit `src/routes/login.tsx` `sendReset` for clearer copy + empty-email focus.
- Edit `src/routes/reset-password.tsx` to show an "expired link" state after a short timeout if no `PASSWORD_RECOVERY`/`SIGNED_IN` event fires.
- Verify Supabase auth `site_url` and `additional_redirect_urls` via the migration/config path; scaffold auth email templates if delivery is the actual blocker.
- No DB schema changes. RLS on `profiles` already allows self-update.