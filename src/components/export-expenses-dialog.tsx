import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { toCSV, downloadCSV } from "@/lib/csv";
import { describeRecurrence, type Recurrence } from "@/lib/recurrence";

type Profile = { id: string; display_name: string | null; email: string };
type Member = { user_id: string; profile: Profile | null };

type ExportRow = {
  id: string;
  description: string;
  amount: number;
  currency: string;
  paid_by: string;
  status: string;
  created_at: string;
  expense_date: string;
  is_template: boolean;
  series_id: string | null;
  recurrence_freq: string | null;
  recurrence_interval: number;
  recurrence_count: number | null;
  recurrence_until: string | null;
  expense_splits: { user_id: string; percentage: number }[];
};


export function ExportExpensesDialog({
  unitId, unitName, members, initialRange, initialFrom, initialTo,
}: {
  unitId: string;
  unitName?: string;
  members: Member[];
  initialRange?: "all" | "range";
  initialFrom?: string;
  initialTo?: string;
}) {
  const [open, setOpen] = useState(false);
  const today = format(new Date(), "yyyy-MM-dd");
  const monthStart = format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), "yyyy-MM-dd");
  const [range, setRange] = useState<"all" | "range">(initialRange ?? "all");
  const [from, setFrom] = useState(initialFrom ?? monthStart);
  const [to, setTo] = useState(initialTo ?? today);
  const [includeSettled, setIncludeSettled] = useState(true);
  const [includeTemplates, setIncludeTemplates] = useState(false);
  const [busy, setBusy] = useState(false);

  // Sync defaults from props when the dialog is opened so it reflects the latest page filter.
  useEffect(() => {
    if (!open) return;
    if (initialRange) setRange(initialRange);
    if (initialFrom) setFrom(initialFrom);
    if (initialTo) setTo(initialTo);
  }, [open, initialRange, initialFrom, initialTo]);

  const nameOf = (uid: string) =>
    members.find((m) => m.user_id === uid)?.profile?.display_name
    ?? members.find((m) => m.user_id === uid)?.profile?.email
    ?? "Unknown";

  const run = async () => {
    setBusy(true);
    try {
      let q = supabase
        .from("expenses")
        .select("id, description, amount, paid_by, status, created_at, expense_date, currency, series_id, is_template, recurrence_freq, recurrence_interval, recurrence_count, recurrence_until, expense_splits(user_id, percentage)")
        .eq("unit_id", unitId)
        .is("deleted_at", null)
        .order("expense_date", { ascending: false });

      if (!includeTemplates) q = q.eq("is_template", false);
      if (!includeSettled) q = q.neq("status", "settled");
      if (range === "range") {
        if (!from || !to) { toast.error("Pick both dates."); setBusy(false); return; }
        const fromIso = new Date(from + "T00:00:00").toISOString();
        // Include the whole "to" day.
        const toDate = new Date(to + "T00:00:00");
        toDate.setDate(toDate.getDate() + 1);
        q = q.gte("expense_date", fromIso).lt("expense_date", toDate.toISOString());
      }


      const { data, error } = await q;
      if (error) { toast.error(error.message); setBusy(false); return; }
      const rows = (data ?? []) as unknown as ExportRow[];
      if (rows.length === 0) {
        toast("No expenses match those filters.");
        setBusy(false);
        return;
      }

      // Build template lookup so we can describe recurrence on each instance.
      const templates = new Map<string, ExportRow>();
      for (const r of rows) {
        if (r.is_template && r.series_id) templates.set(r.series_id, r);
      }

      const headers = [
        "Date", "Description", "Amount", "Currency", "Paid by",
        "Status", "Recurring", "Split",
      ];
      const csvRows = rows.map((r) => {
        const tpl = r.series_id ? templates.get(r.series_id) : undefined;
        const recSource = tpl ?? (r.is_template ? r : null);
        const rec: Recurrence | null = recSource
          ? {
              freq: recSource.recurrence_freq as Recurrence["freq"],
              interval: recSource.recurrence_interval,
              count: recSource.recurrence_count,
              until: recSource.recurrence_until,
            }
          : null;
        const recurringText = rec?.freq ? (describeRecurrence(rec) ?? "Yes") : "No";
        const split = r.expense_splits
          .map((s) => `${nameOf(s.user_id)}: ${s.percentage}%`)
          .join(" | ");
        return {
          Date: format(new Date(r.expense_date), "yyyy-MM-dd"),
          Description: r.is_template ? `${r.description} (template)` : r.description,
          Amount: Number(r.amount).toFixed(2),
          Currency: r.currency || "",
          "Paid by": nameOf(r.paid_by),
          Status: r.status,
          Recurring: recurringText,
          Split: split,
        };
      });

      const csv = toCSV(csvRows, headers);
      const slug = (unitName ?? "expenses").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "expenses";
      const suffix = range === "range" ? `${from}_to_${to}` : today;
      downloadCSV(`expenses-${slug}-${suffix}.csv`, csv);
      toast.success(`Exported ${rows.length} expense${rows.length === 1 ? "" : "s"}.`);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Download className="h-4 w-4" /> Export
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Export expenses</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Range</Label>
            <RadioGroup value={range} onValueChange={(v) => setRange(v as "all" | "range")}>
              <div className="flex items-center gap-2">
                <RadioGroupItem id="range-all" value="all" />
                <Label htmlFor="range-all" className="font-normal">All time</Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem id="range-range" value="range" />
                <Label htmlFor="range-range" className="font-normal">Date range</Label>
              </div>
            </RadioGroup>
          </div>

          {range === "range" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="from">From</Label>
                <Input id="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="to">To</Label>
                <Input id="to" type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox id="settled" checked={includeSettled} onCheckedChange={(v) => setIncludeSettled(!!v)} />
              <Label htmlFor="settled" className="font-normal">Include settled expenses</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="templates" checked={includeTemplates} onCheckedChange={(v) => setIncludeTemplates(!!v)} />
              <Label htmlFor="templates" className="font-normal">Include recurring templates</Label>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={run} disabled={busy}>
            <Download className="h-4 w-4" /> {busy ? "Exporting…" : "Download CSV"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
