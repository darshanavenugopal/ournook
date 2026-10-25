import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Trash2, Repeat, Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { format, subDays, subMonths } from "date-fns";
import { cn } from "@/lib/utils";
import { RecurrenceFields } from "@/components/recurrence-fields";
import { RecurrenceScopeDialog, type RecurrenceScope } from "@/components/recurrence-scope-dialog";
import { EMPTY_RECURRENCE, describeRecurrence, type Recurrence } from "@/lib/recurrence";
import { ExportExpensesDialog } from "@/components/export-expenses-dialog";
import { isLastShowingOfRepeat } from "@/lib/expense-edit";
import { EditExpenseDialog } from "@/components/edit-expense-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";


import { toast } from "sonner";
import { TOP_CURRENCIES, REST_CURRENCIES, formatAmount } from "@/lib/currencies";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/expenses")({
  component: ExpensesPage,
});

type Profile = { id: string; display_name: string | null; email: string };
type Member = { user_id: string; profile: Profile | null };
type Split = { user_id: string; percentage: number };
type Expense = {
  id: string; description: string; amount: number; paid_by: string;
  status: string; created_at: string; expense_date: string; currency: string;
  category: string | null;
  expense_splits: Split[];
  series_id: string | null; is_template: boolean;
  recurrence_freq: string | null; recurrence_interval: number;
  recurrence_count: number | null; recurrence_until: string | null;
};

const DEFAULT_CATEGORIES = ["Travel", "Grocery", "Dining", "Utilities", "Entertainment", "Other"] as const;
const UNASSIGNED = "__unassigned__";

function buildCategoryOptions(expenses: { category: string | null }[]): string[] {
  const set = new Set<string>(DEFAULT_CATEGORIES);
  for (const e of expenses) if (e.category) set.add(e.category);
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}


function ExpensesPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/expenses" });
  const qc = useQueryClient();

  const { data: unit } = useQuery({
    queryKey: ["unit-currency", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("units").select("default_currency").eq("id", unitId).single();
      if (error) throw error;
      return data as { default_currency: string };
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", unitId],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("unit_members")
        .select("user_id")
        .eq("unit_id", unitId);
      if (error) throw error;
      const memberRows = (rows ?? []) as { user_id: string }[];
      if (memberRows.length === 0) return [] as Member[];
      const ids = memberRows.map((r) => r.user_id);
      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .in("id", ids);
      if (pErr) throw pErr;
      const byId = new Map<string, Profile>((profiles ?? []).map((p) => [p.id, p as Profile]));
      return memberRows.map((r) => ({ user_id: r.user_id, profile: byId.get(r.user_id) ?? null }));
    },
  });

  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("expenses")
        .select("id, description, amount, paid_by, status, created_at, expense_date, currency, category, series_id, is_template, recurrence_freq, recurrence_interval, recurrence_count, recurrence_until, expense_splits(user_id, percentage)")
        .eq("unit_id", unitId)
        .is("deleted_at", null)
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as Expense[];
    },
  });

  const [scopeTarget, setScopeTarget] = useState<Expense | null>(null);
  const [editTarget, setEditTarget] = useState<Expense | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [categoryFilters, setCategoryFilters] = useState<string[]>([]);
  const [summaryView, setSummaryView] = useState<"balances" | "totals">("balances");

  type RangePreset = "30d" | "3m" | "6m" | "ytd" | "all" | "custom";
  const [rangePreset, setRangePreset] = useState<RangePreset>("3m");
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>(format(new Date(), "yyyy-MM-dd"));

  const { rangeFrom, rangeTo } = useMemo(() => {
    const startOf = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
    const endOfToday = () => { const x = new Date(); x.setHours(23, 59, 59, 999); return x; };
    switch (rangePreset) {
      case "30d": return { rangeFrom: startOf(subDays(new Date(), 30)), rangeTo: endOfToday() };
      case "3m": return { rangeFrom: startOf(subMonths(new Date(), 3)), rangeTo: endOfToday() };
      case "6m": return { rangeFrom: startOf(subMonths(new Date(), 6)), rangeTo: endOfToday() };
      case "ytd": return { rangeFrom: startOf(new Date(new Date().getFullYear(), 0, 1)), rangeTo: endOfToday() };
      case "all": return { rangeFrom: null as Date | null, rangeTo: null as Date | null };
      case "custom": return {
        rangeFrom: customFrom ? startOf(new Date(customFrom + "T00:00:00")) : null,
        rangeTo: customTo ? new Date(customTo + "T23:59:59.999") : null,
      };
    }
  }, [rangePreset, customFrom, customTo]);

  const rangeLabel = useMemo(() => {
    switch (rangePreset) {
      case "30d": return "Last 30 days";
      case "3m": return "Last 3 months";
      case "6m": return "Last 6 months";
      case "ytd": return "Year to date";
      case "all": return "All time";
      case "custom":
        if (rangeFrom && rangeTo) return `${format(rangeFrom, "d MMM yy")} – ${format(rangeTo, "d MMM yy")}`;
        if (rangeFrom) return `From ${format(rangeFrom, "d MMM yy")}`;
        if (rangeTo) return `Until ${format(rangeTo, "d MMM yy")}`;
        return "Custom";
    }
  }, [rangePreset, rangeFrom, rangeTo]);

  useEffect(() => { setPage(1); }, [categoryFilters, pageSize, rangePreset, customFrom, customTo]);

  const matchesCategory = (cat: string | null) => {
    if (categoryFilters.length === 0) return true;
    if (cat == null) return categoryFilters.includes(UNASSIGNED);
    return categoryFilters.includes(cat);
  };

  const matchesDateRange = (iso: string) => {
    if (!rangeFrom && !rangeTo) return true;
    const d = new Date(iso);
    if (rangeFrom && d < rangeFrom) return false;
    if (rangeTo && d > rangeTo) return false;
    return true;
  };

  const toggleCategoryFilter = (val: string) => {
    setCategoryFilters((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val],
    );
  };

  // Per-currency balances: { CURRENCY: { user_id: amount } }
  const balancesByCurrency = useMemo(() => {
    const out: Record<string, Record<string, number>> = {};
    for (const e of expenses) {
      if (e.status === "settled" || e.is_template) continue;
      if (!matchesCategory(e.category)) continue;
      if (!matchesDateRange(e.expense_date)) continue;
      const cur = e.currency || "INR";
      if (!out[cur]) {
        out[cur] = {};
        for (const m of members) out[cur][m.user_id] = 0;
      }
      out[cur][e.paid_by] = (out[cur][e.paid_by] ?? 0) + Number(e.amount);
      for (const s of e.expense_splits) {
        out[cur][s.user_id] = (out[cur][s.user_id] ?? 0) - Number(e.amount) * Number(s.percentage) / 100;
      }
    }
    return out;
  }, [expenses, members, categoryFilters, rangeFrom, rangeTo]);

  const currencies = Object.keys(balancesByCurrency);

  // Per-currency totals spent: { CURRENCY: { total, count, byPayer } }
  const totalsByCurrency = useMemo(() => {
    const out: Record<string, { total: number; count: number; byPayer: Record<string, number> }> = {};
    for (const e of expenses) {
      if (e.is_template) continue;
      if (!matchesCategory(e.category)) continue;
      if (!matchesDateRange(e.expense_date)) continue;
      const cur = e.currency || "INR";
      if (!out[cur]) {
        out[cur] = { total: 0, count: 0, byPayer: {} };
        for (const m of members) out[cur].byPayer[m.user_id] = 0;
      }
      const amt = Number(e.amount);
      out[cur].total += amt;
      out[cur].count += 1;
      out[cur].byPayer[e.paid_by] = (out[cur].byPayer[e.paid_by] ?? 0) + amt;
    }
    return out;
  }, [expenses, members, categoryFilters, rangeFrom, rangeTo]);

  const totalsCurrencies = Object.keys(totalsByCurrency);

  const nameOf = (uid: string) =>
    members.find((m) => m.user_id === uid)?.profile?.display_name
    ?? members.find((m) => m.user_id === uid)?.profile?.email
    ?? "Someone";

  const settle = async (id: string) => {
    await supabase.from("expenses").update({ status: "settled" }).eq("id", id);
    qc.invalidateQueries({ queryKey: ["expenses", unitId] });
  };

  const categoryOptions = useMemo(() => buildCategoryOptions(expenses), [expenses]);

  const visibleExpenses = useMemo(
    () => expenses.filter((e) => !e.is_template && matchesCategory(e.category) && matchesDateRange(e.expense_date)),
    [expenses, categoryFilters, rangeFrom, rangeTo],
  );
  const totalPages = Math.max(1, Math.ceil(visibleExpenses.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedExpenses = useMemo(
    () => visibleExpenses.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [visibleExpenses, currentPage, pageSize],
  );
  const firstShown = visibleExpenses.length === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const lastShown = Math.min(currentPage * pageSize, visibleExpenses.length);

  // The repeat the expense being edited belongs to, while it is set up.
  const editSeries = useMemo<Recurrence | null>(() => {
    const t = editTarget?.series_id
      ? expenses.find((x) => x.is_template && x.series_id === editTarget.series_id)
      : null;
    return t ? {
      freq: t.recurrence_freq as Recurrence["freq"],
      interval: t.recurrence_interval,
      count: t.recurrence_count,
      until: t.recurrence_until,
    } : null;
  }, [editTarget, expenses]);

  const deletingLastShowing = !!scopeTarget && isLastShowingOfRepeat(expenses, scopeTarget);

  const remove = async (e: Expense) => {
    if (e.series_id) { setScopeTarget(e); return; }
    const { error } = await supabase.rpc("soft_delete_expense", { _id: e.id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["expenses", unitId] });
    toast(`Deleted "${e.description}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rErr } = await supabase.rpc("restore_expense", { _id: e.id });
          if (rErr) return toast.error(rErr.message);
          qc.invalidateQueries({ queryKey: ["expenses", unitId] });
        },
      },
    });
  };

  const removeWithScope = async (scope: RecurrenceScope) => {
    const e = scopeTarget; if (!e) return;
    setScopeTarget(null);
    let ids: string[] = [e.id];
    if (scope === "this") {
      const { error } = await supabase.rpc("soft_delete_expense", { _id: e.id });
      if (error) return toast.error(error.message);
    } else {
      const { data, error } = scope === "future"
        ? await supabase.rpc("soft_delete_expenses_future", { _series: e.series_id!, _from: e.expense_date })
        : await supabase.rpc("soft_delete_series_expense", { _series: e.series_id! });
      if (error) return toast.error(error.message);
      ids = data ?? [];
    }
    qc.invalidateQueries({ queryKey: ["expenses", unitId] });
    toast(scope === "this" ? `Deleted "${e.description}"` : "Deleted recurring expense", {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rErr } = await supabase.rpc("restore_expenses", { _ids: ids });
          if (rErr) return toast.error(rErr.message);
          qc.invalidateQueries({ queryKey: ["expenses", unitId] });
        },
      },
    });
  };


  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">
            {summaryView === "balances" ? "Balances (open)" : "Totals spent"}
            <span className="ml-1">· {rangeLabel}</span>
            {categoryFilters.length > 0 && (
              <span className="ml-1">· {
                categoryFilters.length > 2
                  ? `${categoryFilters.length} selected`
                  : categoryFilters.map((c) => c === UNASSIGNED ? "Unassigned" : c).join(", ")
              }</span>
            )}
            {summaryView === "balances" && currencies.length > 1 && (
              <span className="ml-1">· {currencies.length} currencies</span>
            )}
            {summaryView === "totals" && totalsCurrencies.length > 1 && (
              <span className="ml-1">· {totalsCurrencies.length} currencies</span>
            )}
          </h2>
          <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 min-w-[160px] justify-between text-xs font-normal">
                <CalendarIcon className="h-3.5 w-3.5 mr-1.5 opacity-70" />
                <span className="truncate flex-1 text-left">{rangeLabel}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-64 p-2" align="end">
              <div className="space-y-0.5">
                {([
                  ["30d", "Last 30 days"],
                  ["3m", "Last 3 months"],
                  ["6m", "Last 6 months"],
                  ["ytd", "Year to date"],
                  ["all", "All time"],
                  ["custom", "Custom range"],
                ] as [RangePreset, string][]).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={cn(
                      "flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-sm hover:bg-accent",
                      rangePreset === val && "bg-accent",
                    )}
                    onClick={() => setRangePreset(val)}
                  >
                    <span>{label}</span>
                    {rangePreset === val && <span className="text-xs text-muted-foreground">✓</span>}
                  </button>
                ))}
              </div>
              {rangePreset === "custom" && (
                <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border pt-2">
                  <div className="space-y-1">
                    <Label htmlFor="range-from" className="text-xs">From</Label>
                    <Input
                      id="range-from"
                      type="date"
                      value={customFrom}
                      max={customTo || undefined}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="range-to" className="text-xs">To</Label>
                    <Input
                      id="range-to"
                      type="date"
                      value={customTo}
                      min={customFrom || undefined}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}
            </PopoverContent>
          </Popover>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 w-[160px] justify-between text-xs font-normal">
                <span className="truncate">
                  {categoryFilters.length === 0
                    ? "All categories"
                    : categoryFilters.length === 1
                      ? (categoryFilters[0] === UNASSIGNED ? "Unassigned" : categoryFilters[0])
                      : `${categoryFilters.length} categories`}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-2" align="end">
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                onClick={() => setCategoryFilters([])}
              >
                <span className={cn("text-xs", categoryFilters.length === 0 ? "text-foreground" : "text-muted-foreground")}>
                  All categories
                </span>
              </button>
              <div className="my-1 h-px bg-border" />
              <div className="max-h-64 overflow-y-auto">
                {categoryOptions.map((c) => (
                  <label key={c} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                    <Checkbox
                      checked={categoryFilters.includes(c)}
                      onCheckedChange={() => toggleCategoryFilter(c)}
                    />
                    <span className="truncate">{c}</span>
                  </label>
                ))}
                <label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                  <Checkbox
                    checked={categoryFilters.includes(UNASSIGNED)}
                    onCheckedChange={() => toggleCategoryFilter(UNASSIGNED)}
                  />
                  <span>Unassigned</span>
                </label>
              </div>
              <div className="my-1 h-px bg-border" />
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 flex-1 text-xs"
                  onClick={() => setCategoryFilters([...categoryOptions, UNASSIGNED])}
                >
                  Select all
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 flex-1 text-xs"
                  onClick={() => setCategoryFilters([])}
                >
                  Clear
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          </div>
        </div>
        <Tabs value={summaryView} onValueChange={(v) => setSummaryView(v as "balances" | "totals")} className="mb-3">
          <TabsList className="h-8">
            <TabsTrigger value="balances" className="text-xs">Balances</TabsTrigger>
            <TabsTrigger value="totals" className="text-xs">Totals</TabsTrigger>
          </TabsList>
        </Tabs>
        {summaryView === "balances" ? (
          <>
            {currencies.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open expenses.</p>
            ) : (
              <div className="space-y-4">
                {currencies.map((cur) => (
                  <div key={cur}>
                    {currencies.length > 1 && (
                      <div className="mb-1 text-xs font-medium text-muted-foreground">{cur}</div>
                    )}
                    <div className="grid gap-2 sm:grid-cols-2">
                      {members.map((m) => {
                        const bal = balancesByCurrency[cur][m.user_id] ?? 0;
                        return (
                          <div key={m.user_id} className="flex items-center justify-between rounded-md bg-background px-3 py-2">
                            <span>{m.profile?.display_name ?? m.profile?.email}</span>
                            <span className={`font-mono text-sm ${bal > 0.005 ? "text-emerald-600" : bal < -0.005 ? "text-rose-600" : "text-muted-foreground"}`}>
                              {bal >= 0 ? "+" : ""}{formatAmount(bal, cur)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Positive = the unit owes you. Negative = you owe the unit. No FX conversion — balances are tracked per currency.
            </p>
          </>
        ) : (
          <>
            {totalsCurrencies.length === 0 ? (
              <p className="text-sm text-muted-foreground">No expenses match this filter.</p>
            ) : (
              <div className="space-y-4">
                {totalsCurrencies.map((cur) => {
                  const t = totalsByCurrency[cur];
                  return (
                    <div key={cur}>
                      <div className="mb-2 flex items-baseline justify-between">
                        <div className="text-xs font-medium text-muted-foreground">
                          {cur} · {t.count} {t.count === 1 ? "expense" : "expenses"}
                        </div>
                        <div className="font-mono text-lg font-semibold text-foreground">
                          {formatAmount(t.total, cur)}
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {members.map((m) => {
                          const paid = t.byPayer[m.user_id] ?? 0;
                          return (
                            <div key={m.user_id} className="flex items-center justify-between rounded-md bg-background px-3 py-2">
                              <span>{m.profile?.display_name ?? m.profile?.email}</span>
                              <span className="font-mono text-sm text-muted-foreground">
                                {formatAmount(paid, cur)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Totals include settled expenses and reflect actual spending. Per-member rows show how much each person paid out-of-pocket. No FX conversion — totals are per currency.
            </p>
          </>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <ExportExpensesDialog
          unitId={unitId}
          members={members}
          initialRange={rangeFrom && rangeTo ? "range" : "all"}
          initialFrom={rangeFrom ? format(rangeFrom, "yyyy-MM-dd") : undefined}
          initialTo={rangeTo ? format(rangeTo, "yyyy-MM-dd") : undefined}
        />
        <AddExpenseDialog
          unitId={unitId}
          members={members}
          defaultCurrency={unit?.default_currency ?? "INR"}
          categoryOptions={categoryOptions}
        />
      </div>

      {visibleExpenses.length === 0 ? (
        <p className="text-center text-muted-foreground py-12">No expenses yet.</p>
      ) : (
        <div className="space-y-2">
          {pagedExpenses.map((e) => {
            // Find recurring template metadata via series_id
            const template = e.series_id ? expenses.find((t) => t.is_template && t.series_id === e.series_id) : null;
            const rec = template ? describeRecurrence({
              freq: template.recurrence_freq as Recurrence["freq"],
              interval: template.recurrence_interval,
              count: template.recurrence_count,
              until: template.recurrence_until,
            }) : null;
            return (
              <div
                key={e.id}
                role="button"
                tabIndex={0}
                onClick={() => setEditTarget(e)}
                onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setEditTarget(e); } }}
                className={`rounded-lg border border-border bg-card p-4 cursor-pointer hover:bg-accent/30 transition-colors ${e.status === "settled" ? "opacity-60" : ""}`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-medium flex items-center gap-2 flex-wrap">
                      {e.description}
                      {rec && <Repeat className="h-3.5 w-3.5 text-primary" aria-label={rec} />}
                      {e.category && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                          {e.category}
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Paid by {nameOf(e.paid_by)} · {format(new Date(e.expense_date), "dd-MMM-yy")}
                      {e.status === "settled" && " · settled"}
                    </div>
                    {rec && <div className="mt-0.5 text-xs text-primary">{rec}</div>}
                    <div className="mt-1 text-xs text-muted-foreground">
                      Split: {e.expense_splits.map((s) => `${nameOf(s.user_id)} ${s.percentage}%`).join(" · ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-2" onClick={(ev) => ev.stopPropagation()}>
                    <span className="font-mono">{formatAmount(Number(e.amount), e.currency || "INR")}</span>
                    {e.status === "open" && (
                      <Button size="sm" variant="outline" onClick={() => settle(e.id)}>Settle</Button>
                    )}
                    <Button size="icon" variant="ghost" onClick={() => remove(e)}>

                      <Trash2 className="h-4 w-4" />
                    </Button>

                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {visibleExpenses.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-3">
            <p className="text-xs text-muted-foreground">
              Showing {firstShown}–{lastShown} of {visibleExpenses.length}
            </p>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Per page</span>
              <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                <SelectTrigger className="h-8 w-[72px] text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[10, 25, 50, 100].map((n) => (
                    <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </Button>
              <span className="text-xs text-muted-foreground">Page {currentPage} of {totalPages}</span>
              <Button size="sm" variant="outline" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      )}
      <RecurrenceScopeDialog
        open={!!scopeTarget}
        onOpenChange={(o) => { if (!o) setScopeTarget(null); }}
        action="delete"
        defaultScope={deletingLastShowing ? "all" : "this"}
        note={deletingLastShowing
          ? "This is the only expense showing for this repeat. Deleting only this one keeps the repeat adding new expenses. Choose All occurrences to stop it."
          : undefined}
        onConfirm={removeWithScope}
      />
      <EditExpenseDialog
        unitId={unitId}
        expense={editTarget}
        series={editSeries}
        members={members}
        categoryOptions={categoryOptions}
        onOpenChange={(o) => { if (!o) setEditTarget(null); }}
      />
    </div>
  );
}


function AddExpenseDialog({
  unitId, members, defaultCurrency, categoryOptions,
}: { unitId: string; members: Member[]; defaultCurrency: string; categoryOptions: string[] }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency);
  const [category, setCategory] = useState<string>(UNASSIGNED);
  const [paidBy, setPaidBy] = useState<string>("");
  const [splits, setSplits] = useState<Record<string, string>>({});
  const [recurrence, setRecurrence] = useState<Recurrence>(EMPTY_RECURRENCE);
  const [expenseDate, setExpenseDate] = useState<Date>(new Date());
  const [dateOpen, setDateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const initialize = () => {
    if (members.length === 0) return;
    const equal = (100 / members.length).toFixed(2);
    const obj: Record<string, string> = {};
    members.forEach((m) => (obj[m.user_id] = equal));
    setSplits(obj);
    setPaidBy(members[0].user_id);
    setCurrency(defaultCurrency);
    setCategory(UNASSIGNED);
    setRecurrence(EMPTY_RECURRENCE);
    setExpenseDate(new Date());
  };


  const total = Object.values(splits).reduce((a, b) => a + (Number(b) || 0), 0);

  const submit = async () => {
    if (saving) return;
    if (!description.trim() || !amount || !paidBy) return;
    if (Math.abs(total - 100) > 0.5) return toast.error("Splits must add up to 100%.");
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;

    setSaving(true);
    try {
      const splitRows = Object.entries(splits).filter(([, v]) => Number(v) > 0);
      const expenseDateIso = expenseDate.toISOString();
      const categoryValue = category === UNASSIGNED ? null : category;
      let undo: () => PromiseLike<{ error: { message: string } | null }>;

      if (recurrence.freq) {
        // The series, its first expense and their splits are saved together.
        const { data: seriesId, error } = await supabase.rpc("create_recurring_expense", {
          _unit_id: unitId, _description: description.trim(), _amount: Number(amount),
          _currency: currency, _category: categoryValue as string, _paid_by: paidBy,
          _expense_date: expenseDateIso,
          _freq: recurrence.freq, _interval: recurrence.interval,
          _count: recurrence.count as number, _until: recurrence.until as string,
          _splits: splitRows.map(([uid, pct]) => ({ user_id: uid, percentage: Number(pct) })),
        });
        if (error) return toast.error(error.message);
        undo = () => supabase.rpc("soft_delete_series_expense", { _series: seriesId });
      } else {
        const { data: exp, error } = await supabase.from("expenses").insert({
          unit_id: unitId, description: description.trim(), amount: Number(amount),
          paid_by: paidBy, created_by: u.user.id, currency,
          category: categoryValue,
          expense_date: expenseDateIso,
        }).select().single();

        if (error) return toast.error(error.message);
        const rows = splitRows.map(([uid, pct]) => ({
          expense_id: exp.id, unit_id: unitId, user_id: uid, percentage: Number(pct),
        }));
        const { error: sErr } = await supabase.from("expense_splits").insert(rows);
        if (sErr) return toast.error(sErr.message);
        undo = () => supabase.rpc("soft_delete_expense", { _id: exp.id });
      }
      toast(`Added "${description.trim()}"`, {
        action: {
          label: "Undo",
          onClick: async () => {
            const { error: uErr } = await undo();
            if (uErr) return toast.error(uErr.message);
            qc.invalidateQueries({ queryKey: ["expenses", unitId] });
          },
        },
      });
      setOpen(false);
      setDescription(""); setAmount(""); setSplits({}); setRecurrence(EMPTY_RECURRENCE); setCategory(UNASSIGNED);
      qc.invalidateQueries({ queryKey: ["expenses", unitId] });
    } finally {
      setSaving(false);
    }
  };


  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) initialize(); }}>
      <DialogTrigger asChild>
        <Button><Plus className="h-4 w-4" /> Add expense</Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>New expense</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Groceries" />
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
                <Button
                  type="button"
                  variant="outline"
                  className={cn("w-full justify-start text-left font-normal", !expenseDate && "text-muted-foreground")}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {expenseDate ? format(expenseDate, "dd-MMM-yy") : <span>Pick a date</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={expenseDate}
                  onSelect={(d) => { if (d) { setExpenseDate(d); setDateOpen(false); } }}
                  initialFocus
                  className={cn("p-3 pointer-events-auto")}
                />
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
              <Button type="button" variant="ghost" size="sm" onClick={initialize}>Equalize</Button>
            </div>
            {members.map((m) => (
              <div key={m.user_id} className="flex items-center gap-2">
                <span className="flex-1 text-sm">{m.profile?.display_name ?? m.profile?.email}</span>
                <Input
                  type="number" step="0.01" className="w-24"
                  value={splits[m.user_id] ?? ""}
                  onChange={(e) => setSplits((s) => ({ ...s, [m.user_id]: e.target.value }))}
                />
              </div>
            ))}
            <div className={`text-xs ${Math.abs(total - 100) > 0.5 ? "text-rose-600" : "text-muted-foreground"}`}>
              Total: {total.toFixed(2)}%
              {Math.abs(total - 100) > 0.5 && " (must equal 100)"}
              {total < 100 - 0.5 && ` | ${(100 - total).toFixed(2)}% left`}
              {total > 100 + 0.5 && ` | ${(total - 100).toFixed(2)}% over`}
            </div>
          </div>
          <RecurrenceFields value={recurrence} onChange={setRecurrence} />
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={saving}>{saving ? "Saving…" : "Add expense"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
