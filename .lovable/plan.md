## Fix: Validate login redirect parameter

Add a `safeRedirect` helper in `src/routes/login.tsx` that only accepts relative paths (starts with `/`, not `//`). Apply it everywhere `search.redirect` is consumed.

### Changes to `src/routes/login.tsx`

1. Add helper:
   ```ts
   const safeRedirect = (r?: string) =>
     r && r.startsWith("/") && !r.startsWith("//") ? r : "/app";
   ```
2. In `beforeLoad`: `throw redirect({ to: safeRedirect(s.redirect) })`.
3. In `LoginPage`: `const redirectTarget = safeRedirect(search.redirect);` (used by both `signIn` and `signUp` flows).

No other files affected. No schema/dependency changes.