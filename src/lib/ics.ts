// Minimal RFC 5545 .ics generator — no deps, no OAuth.
// Works with Apple Calendar, Google Calendar (import), Outlook, Fantastical, etc.

type IcsEvent = {
  id: string;
  title: string;
  description?: string | null;
  location_text?: string | null;
  location_lat?: number | null;
  location_lng?: number | null;
  starts_at: string; // ISO
  ends_at: string;   // ISO
  all_day: boolean;
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function fmtUtc(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

// Fold lines > 75 octets per RFC 5545 (simple char-based approximation).
function fold(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [];
  let i = 0;
  while (i < line.length) {
    chunks.push((i === 0 ? "" : " ") + line.slice(i, i + 74));
    i += 74;
  }
  return chunks.join("\r\n");
}

function lines(arr: string[]): string {
  return arr.filter(Boolean).map(fold).join("\r\n");
}

export function eventToVEvent(e: IcsEvent): string {
  const now = fmtUtc(new Date().toISOString());
  const dt = e.all_day
    ? [`DTSTART;VALUE=DATE:${fmtDate(e.starts_at)}`, `DTEND;VALUE=DATE:${fmtDate(e.ends_at)}`]
    : [`DTSTART:${fmtUtc(e.starts_at)}`, `DTEND:${fmtUtc(e.ends_at)}`];

  const parts = [
    "BEGIN:VEVENT",
    `UID:${e.id}@our-nook`,
    `DTSTAMP:${now}`,
    ...dt,
    `SUMMARY:${escapeText(e.title)}`,
    e.description ? `DESCRIPTION:${escapeText(e.description)}` : "",
    e.location_text ? `LOCATION:${escapeText(e.location_text)}` : "",
    e.location_lat != null && e.location_lng != null ? `GEO:${e.location_lat};${e.location_lng}` : "",
    "END:VEVENT",
  ];
  return lines(parts);
}

export function eventsToIcs(events: IcsEvent[], calName: string): string {
  const header = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Our Nook//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(calName)}`,
  ];
  const body = events.map(eventToVEvent);
  return [lines(header), ...body, "END:VCALENDAR"].join("\r\n");
}

export function eventToIcs(event: IcsEvent, calName?: string): string {
  return eventsToIcs([event], calName ?? event.title);
}

export function downloadIcs(filename: string, ics: string): void {
  const safe = filename.replace(/[^\w.\-]+/g, "_");
  const finalName = safe.endsWith(".ics") ? safe : `${safe}.ics`;
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
