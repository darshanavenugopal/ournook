// Plans the row changes for editing part of a repeating event.
//
// A series is stored as several rows sharing a `series_id` (see
// series-delete.ts). Edits follow the usual calendar rules:
// - "this event" changes only the clicked occurrence, on its own date;
// - "this and following" replaces every occurrence from the clicked one on,
//   including occurrences edited earlier, so nothing is left behind twice;
// - "all events" applies the change to every row of the series.
import { addStep, truncateRule, type Recurrence, type RecurrenceFreq } from "@/lib/recurrence";
import { planDeleteFrom, type SeriesRow } from "@/lib/series-delete";

export type SeriesEventRow = SeriesRow & {
  ends_at: string;
  series_id: string | null;
  title: string;
  description: string | null;
  location_text: string | null;
  location_place_id: string | null;
  location_lat: number | null;
  location_lng: number | null;
  all_day: boolean;
};

/** What the edit form holds. Times are for the clicked occurrence. */
export type EventValues = {
  title: string;
  description: string | null;
  location_text: string | null;
  location_place_id: string | null;
  location_lat: number | null;
  location_lng: number | null;
  starts_at: string;
  ends_at: string;
  recurrence: Recurrence;
};

export type Occurrence = { index: number; start: Date };

export type NewEventRow = Omit<SeriesEventRow, "id">;
export type EventPatch = Partial<NewEventRow>;

export type SeriesEditPlan = {
  update: Array<{ id: string; patch: EventPatch }>;
  softDelete: string[];
  insert: NewEventRow[];
};

const SHARED_FIELDS = [
  "title", "description", "location_text", "location_place_id", "location_lat", "location_lng",
] as const;

function ruleOf(r: SeriesRow): Recurrence {
  return {
    freq: r.recurrence_freq as RecurrenceFreq | null,
    interval: r.recurrence_interval,
    count: r.recurrence_count,
    until: r.recurrence_until,
  };
}

function ruleFields(r: Recurrence) {
  if (!r.freq) {
    return { recurrence_freq: null, recurrence_interval: 1, recurrence_count: null, recurrence_until: null };
  }
  return {
    recurrence_freq: r.freq,
    recurrence_interval: r.interval,
    recurrence_count: r.count,
    recurrence_until: r.until,
  };
}

const NO_RULE = ruleFields({ freq: null, interval: 1, count: null, until: null });

function shiftIso(iso: string, ms: number): string {
  return new Date(new Date(iso).getTime() + ms).toISOString();
}

function sharedFrom(v: EventValues) {
  return {
    title: v.title,
    description: v.description,
    location_text: v.location_text,
    location_place_id: v.location_place_id,
    location_lat: v.location_lat,
    location_lng: v.location_lng,
  };
}

/** Shared fields the form changed compared with the clicked row. */
function changedShared(row: SeriesEventRow, v: EventValues): EventPatch {
  const patch: EventPatch = {};
  const next = sharedFrom(v);
  for (const k of SHARED_FIELDS) {
    if (next[k] !== row[k]) (patch as Record<string, unknown>)[k] = next[k];
  }
  return patch;
}

/**
 * The columns a new row of the series copies from `row`. Picked one by one:
 * rows from the database carry more columns (ids, timestamps) than this.
 */
function baseOf(row: SeriesEventRow): NewEventRow {
  return {
    series_id: row.series_id,
    title: row.title,
    description: row.description,
    location_text: row.location_text,
    location_place_id: row.location_place_id,
    location_lat: row.location_lat,
    location_lng: row.location_lng,
    all_day: row.all_day,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    recurrence_freq: row.recurrence_freq,
    recurrence_interval: row.recurrence_interval,
    recurrence_count: row.recurrence_count,
    recurrence_until: row.recurrence_until,
  };
}

/** The series rows, making sure the clicked row is among them. */
function withRow(rows: SeriesEventRow[], row: SeriesEventRow): SeriesEventRow[] {
  return rows.some((r) => r.id === row.id) ? rows : [...rows, row];
}

class PlanBuilder {
  private patches = new Map<string, EventPatch>();
  softDelete: string[] = [];
  insert: NewEventRow[] = [];

  patch(id: string, p: EventPatch) {
    if (Object.keys(p).length === 0) return;
    this.patches.set(id, { ...this.patches.get(id), ...p });
  }

  build(): SeriesEditPlan {
    const update = [...this.patches]
      .filter(([id]) => !this.softDelete.includes(id))
      .map(([id, patch]) => ({ id, patch }));
    return { update, softDelete: this.softDelete, insert: this.insert };
  }
}

/**
 * The rest of `row`'s series after `occ`, as a new row, or null when `occ`
 * was its last occurrence.
 */
export function restartAfter(row: SeriesEventRow, occ: Occurrence): NewEventRow | null {
  const r = ruleOf(row);
  if (!r.freq) return null;
  const remaining = r.count != null ? r.count - (occ.index + 1) : null;
  if (remaining != null && remaining <= 0) return null;
  const nextStart = addStep(occ.start, r.freq, r.interval);
  if (r.until && nextStart > new Date(r.until)) return null;
  const duration = new Date(row.ends_at).getTime() - new Date(row.starts_at).getTime();
  return {
    ...baseOf(row),
    starts_at: nextStart.toISOString(),
    ends_at: new Date(nextStart.getTime() + duration).toISOString(),
    recurrence_count: remaining,
    recurrence_until: remaining != null ? null : r.until,
  };
}

/** "This event": change only the clicked occurrence. */
export function planEditThis(row: SeriesEventRow, occ: Occurrence, v: EventValues): SeriesEditPlan {
  const plan = new PlanBuilder();
  const times = { starts_at: v.starts_at, ends_at: v.ends_at };
  if (!row.recurrence_freq) {
    // Already edited on its own: change that row instead of adding another.
    plan.patch(row.id, { ...sharedFrom(v), ...times });
    return plan.build();
  }
  plan.patch(row.id, truncateRule(ruleOf(row), occ.index, occ.start));
  plan.insert.push({ ...baseOf(row), ...sharedFrom(v), ...times, ...NO_RULE });
  const rest = restartAfter(row, occ);
  if (rest) plan.insert.push(rest);
  return plan.build();
}

/** Where the whole series ends: open-ended, on a date, or at a last occurrence. */
function seriesEnd(rows: SeriesEventRow[]):
  | { kind: "open" }
  | { kind: "until"; until: string }
  | { kind: "last"; start: Date } {
  const recurring = rows.filter((r) => r.recurrence_freq);
  if (recurring.length === 0) return { kind: "open" };
  const last = recurring.reduce((a, b) => (new Date(b.starts_at) > new Date(a.starts_at) ? b : a));
  const r = ruleOf(last);
  if (r.until) return { kind: "until", until: r.until };
  if (r.count == null) return { kind: "open" };
  let cur = new Date(last.starts_at);
  for (let i = 1; i < r.count; i++) cur = addStep(cur, r.freq!, r.interval);
  return { kind: "last", start: cur };
}

/**
 * The rule for the new segment that starts at the clicked occurrence. If the
 * form left the end as it was, the segment ends where the series did.
 */
function followingRule(
  rows: SeriesEventRow[],
  row: SeriesEventRow,
  occ: Occurrence,
  v: EventValues,
): Recurrence {
  const next = v.recurrence;
  if (!next.freq) return next;
  if (next.count !== row.recurrence_count || next.until !== row.recurrence_until) return next;
  const end = seriesEnd(rows);
  if (end.kind === "open") return { ...next, count: null, until: null };
  if (end.kind === "until") return { ...next, count: null, until: end.until };
  // Same number of occurrences up to the old last one, moved with the edit.
  const shift = new Date(v.starts_at).getTime() - occ.start.getTime();
  const lastStart = end.start.getTime() + shift;
  let cur = new Date(v.starts_at);
  let count = 0;
  while (cur.getTime() <= lastStart && count < 500) {
    count++;
    cur = addStep(cur, next.freq, next.interval);
  }
  return { ...next, count: Math.max(1, count), until: null };
}

/** "This and following": replace the series from the clicked occurrence on. */
export function planEditFuture(
  rows: SeriesEventRow[],
  row: SeriesEventRow,
  occ: Occurrence,
  v: EventValues,
): SeriesEditPlan {
  rows = withRow(rows, row);
  const plan = new PlanBuilder();
  if (!row.recurrence_freq && !v.recurrence.freq) {
    // An occurrence edited on its own, still not repeating: change it, and
    // carry the changed details to the later occurrences.
    const shared = changedShared(row, v);
    plan.patch(row.id, { ...sharedFrom(v), starts_at: v.starts_at, ends_at: v.ends_at });
    for (const r of rows) {
      if (r.id !== row.id && new Date(r.starts_at) > occ.start) plan.patch(r.id, shared);
    }
    return plan.build();
  }
  const cut = planDeleteFrom(rows, occ.start);
  for (const { id, patch } of cut.truncate) plan.patch(id, patch);
  plan.softDelete.push(...cut.softDelete);
  plan.insert.push({
    ...baseOf(row),
    ...sharedFrom(v),
    starts_at: v.starts_at,
    ends_at: v.ends_at,
    ...ruleFields(followingRule(rows, row, occ, v)),
  });
  return plan.build();
}

/**
 * "All events": changed details go to every row, and a change of time or
 * length moves every repeating segment by the same amount.
 */
export function planEditAll(
  rows: SeriesEventRow[],
  row: SeriesEventRow,
  occ: Occurrence,
  v: EventValues,
): SeriesEditPlan {
  rows = withRow(rows, row);
  const plan = new PlanBuilder();
  const shared = changedShared(row, v);
  const shift = new Date(v.starts_at).getTime() - occ.start.getTime();
  const duration = new Date(v.ends_at).getTime() - new Date(v.starts_at).getTime();
  const moved = (r: SeriesEventRow): EventPatch => {
    const starts_at = shiftIso(r.starts_at, shift);
    return {
      starts_at,
      ends_at: shiftIso(starts_at, duration),
      ...(r.recurrence_until && shift ? { recurrence_until: shiftIso(r.recurrence_until, shift) } : {}),
    };
  };
  const stopsRepeating = !!row.recurrence_freq && !v.recurrence.freq;

  for (const r of rows) {
    if (r.id === row.id) continue;
    if (stopsRepeating) { plan.softDelete.push(r.id); continue; }
    plan.patch(r.id, shared);
    if (r.recurrence_freq) plan.patch(r.id, moved(r));
  }

  if (!row.recurrence_freq) {
    plan.patch(row.id, { ...shared, starts_at: v.starts_at, ends_at: v.ends_at });
  } else {
    const m = moved(row);
    // Keep an end date the form left alone in step with the moved segment.
    const until = v.recurrence.until === row.recurrence_until ? m.recurrence_until ?? row.recurrence_until : v.recurrence.until;
    plan.patch(row.id, { ...shared, ...m, ...ruleFields({ ...v.recurrence, until }) });
  }
  return plan.build();
}
