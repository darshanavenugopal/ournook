# Manage expense categories per Nook

## What the user gets
A new "Expense categories" section on Nook settings, listing every category for that Nook with:
1. **Rename** — tap the name, edit it, save. Every past and future expense in that category (including repeating ones) moves to the new name.
2. **Add new** — type a name and press Add. Names must be unique (case doesn't count) and can't be blank or "Unassigned".
3. **Delete** — if no expenses use the category, it's deleted right away. If some do, a warning says: "N expenses use this category. They'll move to Unassigned." Confirm or cancel.

The Add/Edit expense dropdowns and the category filter on Expenses will show only this list (plus Unassigned).

## Cases you didn't list (included)
- **Starting list**: each Nook begins with Travel, Grocery, Dining, Utilities, Entertainment, Other, plus any custom names already used on its expenses, so nothing is lost.
- **Merge on rename**: renaming to a name that already exists asks "Merge into X?" and moves those expenses there.
- **Who can edit**: any Nook member (matches how expenses work). You could make it owner-only, like currency and time zone; just say.
- **Repeating expenses**: rename or delete also updates the repeat setup, so new copies use the right category.
- **Order**: shown A–Z.
- **Undo after delete**: a toast with Undo puts the category back and reassigns the same expenses to it.

Not included (say if you want them): category colours or icons, monthly budgets per category, hiding a category without deleting it.

## Technical details
- New table `expense_categories(id, unit_id, name, created_at)`, unique `(unit_id, lower(name))`, member-only RLS through `is_unit_member`, plus grants. A migration backfills the defaults and the distinct `expenses.category` values for each unit; a trigger on `units` insert seeds defaults for new Nooks.
- `expenses.category` stays a text column (no breaking change). SECURITY DEFINER RPCs check membership:
  - `rename_expense_category(_id, _name)` updates the row and `expenses.category` for the unit; merges if the target name exists.
  - `delete_expense_category(_id)` sets matching expenses to NULL and returns the affected ids so Undo can restore them.
  - `restore_expense_category(_unit, _name, _expense_ids)` for Undo.
- Count shown in the warning comes from a `count` query on expenses before confirming.
- In the UI, `buildCategoryOptions` is replaced by a `["expense-categories", unitId]` query, shared by the Expenses page, the edit dialog, and Settings. Realtime invalidation runs on the new table.
- A Vitest test checks the name rules (blank, duplicate ignoring case, reserved "Unassigned").
