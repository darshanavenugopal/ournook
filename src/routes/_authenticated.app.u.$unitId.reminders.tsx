import { useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Trash2, Bell, Download } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/reminders")({
  component: RemindersPage,
});

type Reminder = { id: string; title: string; notes: string | null; due_at: string | null; created_at: string };

function RemindersPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/reminders" });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueAt, setDueAt] = useState("");

  const { data: reminders = [] } = useQuery({
    queryKey: ["reminders", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reminders").select("*").eq("unit_id", unitId)
        .order("due_at", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data as Reminder[];
    },
  });

  const add = async () => {
    if (!title.trim()) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { error } = await supabase.from("reminders").insert({
      unit_id: unitId, title: title.trim(),
      notes: notes.trim() || null,
      due_at: dueAt ? new Date(dueAt).toISOString() : null,
      created_by: u.user.id,
    });
    if (error) return toast.error(error.message);
    setTitle(""); setNotes(""); setDueAt(""); setOpen(false);
    qc.invalidateQueries({ queryKey: ["reminders", unitId] });
  };

  const remove = async (r: Reminder) => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const uid = u.user.id;
    const { error } = await supabase.from("reminders").delete().eq("id", r.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["reminders", unitId] });
    toast(`Deleted "${r.title}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: iErr } = await supabase.from("reminders").insert({
            id: r.id, unit_id: unitId, title: r.title,
            notes: r.notes, due_at: r.due_at, created_by: uid,
          });
          if (iErr) return toast.error(iErr.message);
          qc.invalidateQueries({ queryKey: ["reminders", unitId] });
        },
      },
    });
  };

  const pad = (n: number) => String(n).padStart(2, "0");
  const toIcsDate = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  const escapeIcs = (s: string) =>
    s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

  const downloadIcs = (r: Reminder) => {
    const now = new Date();
    const start = r.due_at ? new Date(r.due_at) : now;
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Our Nook//Reminders//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${r.id}@ournook`,
      `DTSTAMP:${toIcsDate(now)}`,
      `DTSTART:${toIcsDate(start)}`,
      `DTEND:${toIcsDate(end)}`,
      `SUMMARY:${escapeIcs(r.title)}`,
      ...(r.notes ? [`DESCRIPTION:${escapeIcs(r.notes)}`] : []),
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${r.title.replace(/[^a-z0-9]+/gi, "_") || "reminder"}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> Add reminder</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New reminder</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Notes (optional)</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Due (optional)</Label><Input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
            </div>
            <DialogFooter><Button onClick={add}>Add</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {reminders.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-12 text-center">
          <Bell className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-muted-foreground">No reminders yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {reminders.map((r) => (
            <div key={r.id} className="flex items-start justify-between rounded-lg border border-border bg-card p-4">
              <div>
                <div className="font-medium">{r.title}</div>
                {r.notes && <div className="text-sm text-muted-foreground whitespace-pre-wrap">{r.notes}</div>}
                {r.due_at && (
                  <div className="mt-1 text-xs text-muted-foreground">
                    Due {new Date(r.due_at).toLocaleString()}
                  </div>
                )}
              </div>
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" onClick={() => downloadIcs(r)} title="Export to calendar (.ics)">
                  <Download className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => remove(r)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground text-center">
        Tap the download icon to add any reminder to Google, Apple, or Outlook calendars via .ics.
      </p>
    </div>
  );
}
