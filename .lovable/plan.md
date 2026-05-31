## Goal

On the expenses dashboard, let users switch the summary card between two views:

1. **Balances** — current "who owes how much" view (unchanged).
2. **Totals spent** — how much was actually spent, per currency, honoring the current category filter.

## UX

In the summary card header (`src/routes/_authenticated.app.u.$unitId.expenses.tsx`, ~line 201), add a small Tabs control (shadcn `Tabs`) with two options: **Balances** and **Totals**. The category `Select` stays where it is and applies to both views.

Header title updates with the active view:
- Balances view: `Balances (open) · <Category>` (current behavior).
- Totals view: `Totals spent · <Category>`.

## Totals view content

For each currency present in the filtered, non-template expenses:

- **Total spent** — sum of `amount` across all matching expenses (single big number, per currency).
- **Breakdown by payer** — one row per member showing how much that person paid out-of-pocket (sum of `amount` where `paid_by = user_id`). Mirrors the two-column layout of the balances grid for visual consistency.
- **Count** — small muted label: "N expenses".

Scope rules (match existing balances logic):
- Exclude templates (`is_template = false`).
- Apply `matchesCategory(e.category)` with the active category filter.
- Include all statuses (open + settled) so "totals spent" reflects real spending, not just unsettled. Footer note clarifies this.

Empty state: "No expenses match this filter."

Footer helper text swaps with the view:
- Balances: existing "Positive = the unit owes you…" line.
- Totals: "Totals include settled expenses. No FX conversion — totals are per currency."

## Implementation notes (technical)

- Add `const [summaryView, setSummaryView] = useState<"balances" | "totals">("balances")`.
- Add a `totalsByCurrency` `useMemo` alongside `balancesByCurrency`: `{ [currency]: { total: number, count: number, byPayer: Record<userId, number> } }`. Iterate `expenses`, skip templates, apply `matchesCategory`, accumulate.
- Reuse `formatAmount` and the existing currency-loop structure.
- Render the two views as sibling blocks gated on `summaryView`; keep the category `Select` and currency loop shared.
- No DB, schema, query, or routing changes. No new dependencies (Tabs is already in `src/components/ui/tabs.tsx`).
- Files touched: `src/routes/_authenticated.app.u.$unitId.expenses.tsx` only.

## Out of scope

- No changes to the expenses list below the summary (already filtered by category).
- No FX conversion across currencies.
- No per-category breakdown inside the Totals view (filter handles that).
