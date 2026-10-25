import { format, startOfDay } from "date-fns";

export type ListMode = "upcoming" | "past";

export type DayGroup<T> = { key: string; day: Date; items: T[] };

/**
 * Picks the items for the calendar List view. "upcoming" keeps everything
 * from the start of today up to `horizonEnd`, soonest first. "past" keeps
 * everything before today, most recent first.
 */
export function selectListItems<T extends { start: Date }>(
  items: T[],
  mode: ListMode,
  now: Date,
  horizonEnd: Date,
): T[] {
  const today = startOfDay(now).getTime();
  if (mode === "past") {
    return items
      .filter((it) => it.start.getTime() < today)
      .sort((a, b) => +b.start - +a.start);
  }
  return items
    .filter((it) => it.start.getTime() >= today && it.start <= horizonEnd)
    .sort((a, b) => +a.start - +b.start);
}

/** Groups already-sorted items by their local calendar day, keeping order. */
export function groupByDay<T extends { start: Date }>(items: T[]): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const it of items) {
    const key = format(it.start, "yyyy-MM-dd");
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(it);
    else groups.push({ key, day: startOfDay(it.start), items: [it] });
  }
  return groups;
}

/**
 * Time line for one list row. Uses the occurrence's own start and end, so each
 * repeat of a series shows its own date rather than the series' first date.
 */
export function describeOccurrenceTime(start: Date, end: Date, allDay: boolean): string {
  if (allDay) {
    // All-day ends are usually exclusive (midnight after the last day).
    const lastDay = end > start ? new Date(end.getTime() - 1) : start;
    const oneDay = format(start, "yyyy-MM-dd") === format(lastDay, "yyyy-MM-dd");
    return oneDay ? "All day" : `All day → ${format(lastDay, "EEE dd-MMM")}`;
  }
  const sameDay = format(start, "yyyy-MM-dd") === format(end, "yyyy-MM-dd");
  const endFmt = sameDay ? "h:mm a" : "EEE dd-MMM, h:mm a";
  return `${format(start, "h:mm a")} → ${format(end, endFmt)}`;
}

/** Heading for a day group, e.g. "Today · Sun 25-Oct-26". */
export function dayHeading(day: Date, now: Date): string {
  const diff = Math.round((startOfDay(day).getTime() - startOfDay(now).getTime()) / 86_400_000);
  const label = format(day, "EEE dd-MMM-yy");
  if (diff === 0) return `Today · ${label}`;
  if (diff === 1) return `Tomorrow · ${label}`;
  if (diff === -1) return `Yesterday · ${label}`;
  return label;
}
