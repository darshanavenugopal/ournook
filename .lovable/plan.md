# Plan: Install Couple App PRD as a Project Skill

Create a Lovable skill so the PRD is automatically surfaced as ground truth during every relevant request in this session (and future ones).

## Files to create

1. `.workspace/skills/couple-app-prd/SKILL.md`
   - Frontmatter with `name`, and a `description` rich in retrieval keywords (couple app, shared calendar, expense splitter, shared lists, MVP scope, MoSCoW, ledger, WASA) so it auto-loads on relevant tasks.
   - Body: a concise summary of the PRD covering Problem, Hypothesis, ICP (Tiru & Dash), MoSCoW scope (Must/Should/Could/Won't), in-house ledger schema + math, Living vs Curated Lists, competitors, trade-offs, and success metrics (WASA, Feature Interconnectivity, Ledger Retention).
   - Explicit rules:
     - Treat this PRD as ground truth. When a request conflicts with it, flag the conflict before building.
     - MVP scope is strictly the Must-Have trio: bidirectional Google/Apple calendar sync, unlimited 2-person expense ledger, real-time shared lists. Don't build Should/Could items unless asked.
     - Never build Won't-Have items (AI notes, presence tracking).
     - Use the ledger schema (Expense_ID, Created_By, Amount, Description, Split_Ratio, Status) and the ΔB = E × (P_B/100) formula verbatim.
     - Use WebSockets/realtime for Living Lists; rich metadata fields for Curated Lists.
   - Reference: `See reference.md for the full PRD verbatim.`

2. `.workspace/skills/couple-app-prd/reference.md`
   - Full PRD text preserved verbatim for lookup.

3. `mem://index.md` (Core rule)
   - One-liner: "Couple app PRD is ground truth — see skill `couple-app-prd`. MVP = calendar sync + 2-person ledger + real-time shared lists. North Star = WASA."

## Behavior after install

- The skill body auto-surfaces when the user's request matches couple-app keywords; I'll cite it when scoping features.
- The memory Core line guarantees the constraint applies on every turn even before the skill body loads.
- I will not start building product features in this turn — that's a separate request.
