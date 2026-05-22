import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  RadioGroup, RadioGroupItem,
} from "@/components/ui/radio-group";
import type { Recurrence, RecurrenceFreq } from "@/lib/recurrence";

type EndKind = "never" | "count" | "until";

function endKindOf(r: Recurrence): EndKind {
  if (r.count != null) return "count";
  if (r.until != null) return "until";
  return "never";
}

/** Convert ISO timestamp -> yyyy-mm-dd for date input */
function isoToDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toISOString().slice(0, 10);
}

export function RecurrenceFields({
  value, onChange,
}: { value: Recurrence; onChange: (r: Recurrence) => void }) {
  const endKind = endKindOf(value);

  const setFreq = (f: string) => {
    if (f === "none") onChange({ ...value, freq: null });
    else onChange({ ...value, freq: f as RecurrenceFreq });
  };

  const setEndKind = (k: EndKind) => {
    if (k === "never") onChange({ ...value, count: null, until: null });
    else if (k === "count") onChange({ ...value, count: value.count ?? 10, until: null });
    else onChange({ ...value, until: value.until ?? new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString(), count: null });
  };

  const unitLabel =
    value.freq === "daily" ? "days"
    : value.freq === "weekly" ? "weeks"
    : value.freq === "monthly" ? "months"
    : value.freq === "yearly" ? "years" : "";

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Repeats</Label>
          <Select value={value.freq ?? "none"} onValueChange={setFreq}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Never</SelectItem>
              <SelectItem value="daily">Daily</SelectItem>
              <SelectItem value="weekly">Weekly</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="yearly">Yearly</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {value.freq && (
          <div className="space-y-1.5">
            <Label className="text-xs">Every</Label>
            <div className="flex items-center gap-2">
              <Input
                type="number" min={1} className="w-20"
                value={value.interval}
                onChange={(e) => onChange({ ...value, interval: Math.max(1, Number(e.target.value) || 1) })}
              />
              <span className="text-sm text-muted-foreground">{unitLabel}</span>
            </div>
          </div>
        )}
      </div>

      {value.freq && (
        <div className="space-y-2">
          <Label className="text-xs">Ends</Label>
          <RadioGroup value={endKind} onValueChange={(v) => setEndKind(v as EndKind)} className="space-y-1.5">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <RadioGroupItem value="never" /> Never
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <RadioGroupItem value="count" />
              <span>After</span>
              <Input
                type="number" min={1} className="w-20 h-7"
                value={value.count ?? ""}
                disabled={endKind !== "count"}
                onChange={(e) => onChange({ ...value, count: Math.max(1, Number(e.target.value) || 1), until: null })}
              />
              <span>occurrences</span>
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <RadioGroupItem value="until" />
              <span>On</span>
              <Input
                type="date" className="w-40 h-7"
                value={isoToDate(value.until)}
                disabled={endKind !== "until"}
                onChange={(e) => {
                  const d = e.target.value ? new Date(`${e.target.value}T23:59:59`).toISOString() : null;
                  onChange({ ...value, until: d, count: null });
                }}
              />
            </label>
          </RadioGroup>
        </div>
      )}
    </div>
  );
}
