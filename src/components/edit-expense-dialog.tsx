import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Calendar as CalendarIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { TOP_CURRENCIES, REST_CURRENCIES } from "@/lib/currencies";
import { RecurrenceFields } from "@/components/recurrence-fields";
import { RecurrenceScopeDialog, type RecurrenceScope } from "@/components/recurrence-scope-dialog";
import { EMPTY_RECURRENCE, sameRecurrence, type Recurrence } from "@/lib/recurrence";

type Profile = { id: string; display_name: string | null; email: string };
type Member = { user_id: string; profile: Profile | null };
type Split = { user_id: string; percentage: number };
export type EditableExpense = {
  id: string; description: string; amount: number; paid_by: string;
  currency: string; expense_date: string; category: string | null;
  expense_splits: Split[];
};

const UNASSIGNED = "__unassigned__";

export function EditExpenseDialog({
  unitId, expense, series, members, categoryOptions, onOpenChange,
}: {
  unitId: string;
  expense: EditableExpense | null;
  /** The repeat this expense belongs to, while it is still set up. */
  series: Recurrence | null;
  members: Member[];
  categoryOptions: string[];
  onOpenChange: (open: boolean) => void;
}) {
  const qc = useQueryClient();
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [category, setCategory] = useState<string>(UNASSIGNED);
  const [paidBy, setPaidBy] = useState("");
  const [splits, setSplits] = useState<Record<string, string>>({});
  const [expenseDate, setExpenseDate] = useState<Date>(new Date());
  const [dateOpen, setDateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recurrence, setRecurrence] = useState<Recurrence>(EMPTY_RECURRENCE);
  const [scopeOpen, setScopeOpen] = useState(false);
  const repeatChanged = !!series && !sameRecurrence(recurrence, series);

  useEffect(() => {
    if (!expense) return;
    setRecurrence(series ?? EMPTY_RECURRENCE);
    setDescription(expense.description);
    setAmount(String(expense.amount));
    setCurrency(expense.currency || "INR");
    setCategory(expense.category ?? UNASSIGNED);
    setPaidBy(expense.paid_by);
    setExpenseDate(new Date(expense.expense_date));
    const obj: Record<string, string> = {};
    for (const m of members) {
      const s = expense.expense_splits.find((x) => x.user_id === m.user_id);
      obj[m.user_id] = s ? String(s.percentage) : "0";
    }
    setSplits(obj);
  }, [expense, series, members]);

  const equalize = () => {
    if (members.length === 0) return;
    const equal = (100 / members.length).toFixed(2);
    const obj: Record<string, string> = {};
    members.forEach((m) => (obj[m.user_id] = equal));
    setSplits(obj);
  };

  const total = Object.values(splits).reduce((a, b) => a + (Number(b) || 0), 0);

  // Write a version of the expense and replace its splits.
  const write = async (id: string, fields: {
    description: string; amount: number; currency: string; category: string | null;
    paid_by: string; expense_date: string;
  }, splitRows: Split[]) => {
    const { error: uErr } = await supabase.from("expenses").update(fields).eq("id", id);
    if (uErr) return uErr;
    const { error: dErr } = await supabase.from("expense_splits").delete().eq("expense_id", id);
    if (dErr) return dErr;
    const { error: iErr } = await supabase.from("expense_splits").insert(
      splitRows.map((s) => ({ expense_id: id, unit_id: unitId, user_id: s.user_id, percentage: s.percentage })),
    );
    return iErr;
  };

  const save = () => {
    if (!expense) return;
    if (!description.trim() || !amount || !paidBy) return;
    if (Math.abs(total - 100) > 0.5) return toast.error("Splits must add up to 100%.");
    if (series) setScopeOpen(true);
    else void saveWith("this");
  };

  const saveWith = async (scope: RecurrenceScope) => {
    if (!expense) return;
    setSaving(true);
    const fields = {
      description: description.trim(),
      amount: Number(amount),
      currency,
      category: category === UNASSIGNED ? null : category,
      paid_by: paidBy,
    };
    const splitRows = Object.entries(splits)
      .filter(([, v]) => Number(v) > 0)
      .map(([uid, pct]) => ({ user_id: uid, percentage: Number(pct) }));

    let undo: () => Promise<{ message: string } | null>;
    if (scope === "this") {
      const before = expense;
      const err = await write(expense.id, { ...fields, expense_date: expenseDate.toISOString() }, splitRows);
      setSaving(false);
      if (err) return toast.error(err.message);
      undo = () => write(before.id, {
        description: before.description,
        amount: before.amount,
        currency: before.currency,
        category: before.category,
        paid_by: before.paid_by,
        expense_date: before.expense_date,
      }, before.expense_splits);
    } else {
      // The series and the chosen occurrences change together in the database.
      const { data: undoId, error } = await supabase.rpc("edit_expense_series", {
        _expense_id: expense.id,
        _scope: scope,
        _fields: fields,
        _splits: splitRows,
        _rule: recurrence,
        _expense_date: expenseDate.toISOString(),
      });
      setSaving(false);
      if (error) return toast.error(error.message);
      undo = async () => (await supabase.rpc("undo_expense_edit", { _undo: undoId })).error;
    }

    onOpenChange(false);
    qc.invalidateQueries({ queryKey: ["expenses", unitId] });
    toast.success(scope === "this" ? "Expense updated" : "Recurring expense updated", {
      action: {
        label: "Undo",
        onClick: async () => {
          const uErr = await undo();
          if (uErr) return toast.error(uErr.message);
          qc.invalidateQueries({ queryKey: ["expenses", unitId] });
        },
      },
    });
  };

  return (
    <Dialog open={!!expense} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Edit expense</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5 col-span-2">
              <Label>Amount</Label>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Currency</Label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TOP_CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>{c.code}</SelectItem>
                  ))}
                  <SelectSeparator />
                  {REST_CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>{c.code}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Popover open={dateOpen} onOpenChange={setDateOpen}>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline"
                  className={cn("w-full justify-start text-left font-normal", !expenseDate && "text-muted-foreground")}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {expenseDate ? format(expenseDate, "dd-MMM-yy") : <span>Pick a date</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single" selected={expenseDate}
                  onSelect={(d) => { if (d) { setExpenseDate(d); setDateOpen(false); } }}
                  initialFocus className={cn("p-3 pointer-events-auto")} />
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                <SelectSeparator />
                {categoryOptions.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Paid by</Label>
            <Select value={paidBy} onValueChange={setPaidBy}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.user_id} value={m.user_id}>
                    {m.profile?.display_name ?? m.profile?.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Split (%)</Label>
              <Button type="button" variant="ghost" size="sm" onClick={equalize}>Equalize</Button>
            </div>
            {members.map((m) => (
              <div key={m.user_id} className="flex items-center gap-2">
                <span className="flex-1 text-sm">{m.profile?.display_name ?? m.profile?.email}</span>
                <Input type="number" step="0.01" className="w-24"
                  value={splits[m.user_id] ?? ""}
                  onChange={(e) => setSplits((s) => ({ ...s, [m.user_id]: e.target.value }))} />
              </div>
            ))}
            <div className={`text-xs ${Math.abs(total - 100) > 0.5 ? "text-rose-600" : "text-muted-foreground"}`}>
              Total: {total.toFixed(2)}%
              {Math.abs(total - 100) > 0.5 && " (must equal 100)"}
              {total < 100 - 0.5 && ` | ${(100 - total).toFixed(2)}% left`}
              {total > 100 + 0.5 && ` | ${(total - 100).toFixed(2)}% over`}
            </div>
          </div>
          {series && (
            <div className="space-y-1.5">
              <RecurrenceFields value={recurrence} onChange={setRecurrence} />
              {repeatChanged && (
                <p className="text-xs text-muted-foreground">
                  New repeat settings replace the expenses you pick next with the new dates.
                </p>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>Save changes</Button>
        </DialogFooter>
      </DialogContent>
      <RecurrenceScopeDialog
        open={scopeOpen}
        onOpenChange={setScopeOpen}
        action="edit"
        disabledScopes={repeatChanged ? ["this"] : undefined}
        onConfirm={(scope) => void saveWith(scope)}
      />
    </Dialog>
  );
}
