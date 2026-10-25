// Plans the row changes for deleting part of a repeating event.
//
// A series is stored as several rows sharing a `series_id`: recurring
// segments, plus one-off rows for occurrences edited with "this event".
// Deletes therefore have to look at every row of the series, not just the
// one that was clicked.
import { addStep, truncateRule, type Recurrence, type RecurrenceFreq } from "@/lib/recurrence";

export type SeriesRow = {
  id: string;
  starts_at: string;
  recurrence_freq: string | null;
  recurrence_interval: number;
  recurrence_count: number | null;
  recurrence_until: string | null;
};

export type SeriesDeletePlan = {
  softDelete: string[];
  truncate: Array<{
    id: string;
    patch: { recurrence_count: number | null; recurrence_until: string | null };
  }>;
};

function ruleOf(r: SeriesRow): Recurrence {
  return {
    freq: r.recurrence_freq as RecurrenceFreq | null,
    interval: r.recurrence_interval,
    count: r.recurrence_count,
    until: r.recurrence_until,
  };
}

/** First occurrence of `row` at or after `cutoff`, or null if the row ends before it. */
function firstOccurrenceFrom(
  row: SeriesRow,
  cutoff: Date,
  hardCap = 500,
): { index: number; start: Date } | null {
  const r = ruleOf(row);
  if (!r.freq) return null;
  const until = r.until ? new Date(r.until) : null;
  const limit = Math.min(r.count ?? hardCap, hardCap);
  let cur = new Date(row.starts_at);
  for (let i = 0; i < limit; i++) {
    if (until && cur > until) return null;
    if (cur >= cutoff) return { index: i, start: cur };
    cur = addStep(cur, r.freq, r.interval);
  }
  return null;
}

/** Remove a single one-off row (an occurrence edited with "this event"). */
export function planDeleteOneOff(row: SeriesRow): SeriesDeletePlan {
  return { softDelete: [row.id], truncate: [] };
}

/**
 * "This and following": remove every occurrence of the series from `cutoff`
 * on. Rows starting at or after it are deleted; recurring rows that start
 * before it and run past it are cut short.
 */
export function planDeleteFrom(rows: SeriesRow[], cutoff: Date): SeriesDeletePlan {
  const plan: SeriesDeletePlan = { softDelete: [], truncate: [] };
  for (const row of rows) {
    if (new Date(row.starts_at) >= cutoff) {
      plan.softDelete.push(row.id);
      continue;
    }
    const occ = firstOccurrenceFrom(row, cutoff);
    if (occ) plan.truncate.push({ id: row.id, patch: truncateRule(ruleOf(row), occ.index, occ.start) });
  }
  return plan;
}
