## Your question: password attempt limits

Lovable Cloud (Supabase Auth) does **not** lock a user account after N wrong passwords. There's no per-user lockout or cooldown built in. What it does enforce is an **IP-based rate limit on the token endpoint** — by default roughly **30 requests per 5 minutes per IP address**. Beyond that the API returns HTTP 429 until the window resets. This is a platform-level setting, not something we configure in code.

If you want a stricter policy (e.g. lock a user after 5 wrong attempts for 15 minutes), that would need custom logic (tracking attempts in a table + a server function gating sign-in). Let me know if you'd like that — it's out of scope for this plan unless you say so.

## Changes to implement

### 1. Show/hide password toggle
Add an eye / eye-off icon button inside every password field. Clicking it toggles `type` between `password` and `text`.

Affected forms:
- `src/routes/login.tsx` — Sign in password, Create account password
- `src/routes/reset-password.tsx` — New password (and confirm, if present)

Approach: introduce a small `PasswordField` component (in `src/components/password-field.tsx`) that wraps `Input` + a `Button variant="ghost" size="icon"` with Lucide `Eye` / `EyeOff`. Reuse it in both routes. Uses semantic tokens (`text-muted-foreground`) — no custom colors.

### 2. Prompt browsers to save the password
Browsers (Chrome, Safari, 1Password, etc.) trigger the "Save password?" prompt when forms expose the right `autocomplete` attributes and inputs have stable `name`s. Today the fields don't set these.

Add to the existing forms:
- Email input → `name="email"` `autocomplete="email"`
- Sign-in password → `name="password"` `autocomplete="current-password"`
- Sign-up password → `name="new-password"` `autocomplete="new-password"`
- Reset-password new password → `name="new-password"` `autocomplete="new-password"`
- Display name → `name="name"` `autocomplete="name"`

The new `PasswordField` will forward an `autoComplete` prop so each usage picks the right value. The shared `Field` helper in `login.tsx` will also gain `name` / `autoComplete` props.

No DB, RLS, or backend changes. Pure frontend.
