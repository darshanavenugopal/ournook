// Recurrence helpers shared by expenses / events / reminders.
import { format } from "date-fns";

export type RecurrenceFreq = "daily" | "weekly" | "monthly" | "yearly";

export type Recurrence = {
  freq: RecurrenceFreq | null; // null = no repeat
  interval: number;            // every N units
  count: number | null;        // max occurrences
  until: string | null;        // ISO timestamp end date
};

export const EMPTY_RECURRENCE: Recurrence = {
  freq: null, interval: 1, count: null, until: null,
};

export function describeRecurrence(r: Recurrence): string | null {
  if (!r.freq) return null;
  const unit =
    r.freq === "daily" ? (r.interval === 1 ? "day" : "days")
    : r.freq === "weekly" ? (r.interval === 1 ? "week" : "weeks")
    : r.freq === "monthly" ? (r.interval === 1 ? "month" : "months")
    : (r.interval === 1 ? "year" : "years");
  let s = r.interval === 1 ? `Repeats every ${unit.replace(/s$/, "")}` : `Every ${r.interval} ${unit}`;
  if (r.count) s += ` · ${r.count} times`;
  else if (r.until) s += ` · until ${format(new Date(r.until), "dd-MMM-yy")}`;
  return s;
}

/**
 * ISO timestamp -> yyyy-mm-dd for a date input, in local time. The end date
 * is saved as 23:59:59 local, which is already the next day in UTC west of
 * Greenwich.
 */
export function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return format(new Date(iso), "yyyy-MM-dd");
}

/** Whether two repeat rules are the same (end dates compared as moments). */
export function sameRecurrence(a: Recurrence, b: Recurrence): boolean {
  if (a.freq !== b.freq) return false;
  if (!a.freq) return true;
  const time = (iso: string | null) => (iso ? new Date(iso).getTime() : null);
  return a.interval === b.interval && a.count === b.count && time(a.until) === time(b.until);
}

/** Add one recurrence step. */
export function addStep(from: Date, freq: RecurrenceFreq, interval: number): Date {
  const d = new Date(from.getTime());
  switch (freq) {
    case "daily": d.setDate(d.getDate() + interval); break;
    case "weekly": d.setDate(d.getDate() + interval * 7); break;
    case "monthly": d.setMonth(d.getMonth() + interval); break;
    case "yearly": d.setFullYear(d.getFullYear() + interval); break;
  }
  return d;
}

/**
 * Expand occurrences of a recurring event within [rangeStart, rangeEnd].
 * The first occurrence is the event's own start; subsequent are stepped.
 */
export function expandOccurrences(
  startsAt: Date,
  endsAt: Date,
  r: Recurrence,
  rangeStart: Date,
  rangeEnd: Date,
  hardCap = 500,
): Array<{ start: Date; end: Date; index: number }> {
  if (!r.freq) {
    if (endsAt < rangeStart || startsAt > rangeEnd) return [];
    return [{ start: startsAt, end: endsAt, index: 0 }];
  }
  const duration = endsAt.getTime() - startsAt.getTime();
  const out: Array<{ start: Date; end: Date; index: number }> = [];
  let cur = new Date(startsAt.getTime());
  let i = 0;
  const limit = r.count ?? hardCap;
  const until = r.until ? new Date(r.until) : null;

  while (i < limit && i < hardCap) {
    if (until && cur > until) break;
    if (cur > rangeEnd) break;
    const end = new Date(cur.getTime() + duration);
    if (end >= rangeStart) out.push({ start: new Date(cur), end, index: i });
    cur = addStep(cur, r.freq, r.interval);
    i++;
  }
  return out;
}

/**
 * Truncate a series so the original ends before `occurrenceStart`.
 * Returns the patch to apply to the original template row.
 * If the rule used `count`, we keep only the occurrences before this one.
 */
export function truncateRule(
  r: Recurrence,
  occurrenceIndex: number,
  occurrenceStart: Date,
): { recurrence_count: number | null; recurrence_until: string | null } {
  if (r.count != null) {
    // Keep occurrences [0, occurrenceIndex)
    return { recurrence_count: Math.max(0, occurrenceIndex), recurrence_until: null };
  }
  // Until = 1ms before this occurrence
  const until = new Date(occurrenceStart.getTime() - 1).toISOString();
  return { recurrence_count: null, recurrence_until: until };
}

/**
 * Build the rule for a new "tail" template that starts at occurrenceIndex.
 * Caps preserve the remaining count or pass through `until`.
 */
export function tailRule(
  r: Recurrence,
  occurrenceIndex: number,
): { recurrence_count: number | null; recurrence_until: string | null } {
  if (r.count != null) {
    return { recurrence_count: Math.max(1, r.count - occurrenceIndex), recurrence_until: null };
  }
  return { recurrence_count: null, recurrence_until: r.until };
}


/**
 * Whether editing this row should ask "this / following / all". Only rows that
 * carry a rule do; a one-off row in a series (an occurrence edited on its own)
 * is saved directly.
 */
export function needsScopeChoice(row: { series_id: string | null; recurrence_freq: string | null }): boolean {
  return !!row.series_id && !!row.recurrence_freq;
}
