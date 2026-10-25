// Saving an edited expense, for one occurrence or for a repeating series.
import type { supabase as Client } from "@/integrations/supabase/client";
import type { Recurrence } from "@/lib/recurrence";

export type EditScope = "this" | "future" | "all";
type Split = { user_id: string; percentage: number };
type DbError = { message: string } | null;

/** What edit_expense_series calls each scope. The dialog says "future" for "This and following". */
export const SERIES_SCOPE = { future: "following", all: "all" } as const;

export type ExpenseFields = {
  description: string; amount: number; currency: string; category: string | null; paid_by: string;
};

export type ExpenseBefore = ExpenseFields & {
  id: string; expense_date: string; expense_splits: Split[];
};

/**
 * Save the edit with the chosen scope. Returns the error, or a function that
 * undoes the save.
 */
export async function saveExpenseEdit(
  client: Pick<typeof Client, "from" | "rpc">,
  args: {
    unitId: string;
    expense: ExpenseBefore;
    scope: EditScope;
    fields: ExpenseFields;
    expenseDate: string;
    splits: Split[];
    rule: Recurrence;
  },
): Promise<{ error: DbError; undo?: () => Promise<DbError> }> {
  const { unitId, expense, scope, fields, expenseDate, splits, rule } = args;

  // Write a version of one expense and replace its splits.
  const write = async (id: string, row: ExpenseFields & { expense_date: string }, rows: Split[]) => {
    const { error: uErr } = await client.from("expenses").update(row).eq("id", id);
    if (uErr) return uErr;
    const { error: dErr } = await client.from("expense_splits").delete().eq("expense_id", id);
    if (dErr) return dErr;
    const { error: iErr } = await client.from("expense_splits").insert(
      rows.map((s) => ({ expense_id: id, unit_id: unitId, user_id: s.user_id, percentage: s.percentage })),
    );
    return iErr;
  };

  if (scope === "this") {
    const error = await write(expense.id, { ...fields, expense_date: expenseDate }, splits);
    if (error) return { error };
    return {
      error: null,
      undo: () => write(expense.id, {
        description: expense.description,
        amount: expense.amount,
        currency: expense.currency,
        category: expense.category,
        paid_by: expense.paid_by,
        expense_date: expense.expense_date,
      }, expense.expense_splits),
    };
  }

  // The series and the chosen occurrences change together in the database.
  const { data: undoId, error } = await client.rpc("edit_expense_series", {
    _expense_id: expense.id,
    _scope: SERIES_SCOPE[scope],
    _fields: fields,
    _splits: splits,
    _rule: rule,
    _expense_date: expenseDate,
  });
  if (error) return { error };
  return {
    error: null,
    undo: async () => (await client.rpc("undo_expense_edit", { _undo: undoId })).error,
  };
}

/**
 * Whether this is the only expense still showing for a repeat that keeps
 * going. Deleting just it would leave the repeat with nothing on screen.
 */
export function isLastShowingOfRepeat(
  rows: { id: string; series_id: string | null; is_template: boolean }[],
  target: { id: string; series_id: string | null },
): boolean {
  if (!target.series_id) return false;
  const inSeries = rows.filter((r) => r.series_id === target.series_id);
  return inSeries.some((r) => r.is_template)
    && inSeries.every((r) => r.is_template || r.id === target.id);
}
