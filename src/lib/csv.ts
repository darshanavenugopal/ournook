// Tiny CSV builder + browser download helper. No external deps.

function escapeCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Prevent CSV formula injection: prefix risky leading characters with a single quote
  // so spreadsheet apps (Excel, LibreOffice, Google Sheets) treat them as text.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCSV(rows: Array<Record<string, unknown>>, headers: string[]): string {
  const head = headers.map(escapeCell).join(",");
  const body = rows
    .map((r) => headers.map((h) => escapeCell(r[h])).join(","))
    .join("\n");
  // UTF-8 BOM so Excel detects encoding correctly.
  return "\ufeff" + head + "\n" + body + "\n";
}

export function downloadCSV(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
