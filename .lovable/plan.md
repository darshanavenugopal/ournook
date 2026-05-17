## What I found

The Expenses screen still uses the old member query:

```text
unit_members.select("user_id, profiles(id, display_name, email)")
```

That is the same pattern that previously broke Unit Settings. Because there is no declared database relationship between `unit_members.user_id` and `profiles.id`, the embedded `profiles(...)` data does not reliably load. As a result, the expense modal receives an empty/invalid members list, so **Paid by** and **Split (%)** do not show the unit members.

## Plan

1. Update `src/routes/_authenticated.app.u.$unitId.expenses.tsx` to load members the same safer way as Unit Settings:
   - Query `unit_members` for `user_id` and `role` by `unit_id`.
   - Query `profiles` separately for those user IDs.
   - Merge the results in code.

2. Keep the current expense UI unchanged, but make the member labels robust:
   - Prefer display name if present.
   - Fall back to email.
   - Fall back to `Member` only if profile data is missing.

3. Ensure the fixed member list drives all affected areas:
   - **Paid by** dropdown.
   - **Split (%)** rows.
   - Balance cards.
   - Existing expense “Paid by …” and split labels.

4. Add a small empty/loading guard in the Add expense dialog so the user is not shown a blank selector if members are still loading or unavailable.

No database change is needed.