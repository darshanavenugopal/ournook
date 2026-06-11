import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { RecurrenceFields } from "@/components/recurrence-fields";
import { RecurrenceScopeDialog, type RecurrenceScope } from "@/components/recurrence-scope-dialog";
import { EMPTY_RECURRENCE, type Recurrence } from "@/lib/recurrence";
import { Trash2 } from "lucide-react";

export type UnitMember = { user_id: string; display_name: string };
const UNASSIGNED = "__unassigned__";
import { toast } from "sonner";

export type Task = {
  id: string;
  title: string;
  notes: string | null;
  due_at: string | null;
  created_at: string;
  completed_at: string | null;
  list_item_id: string | null;
  recurrence_freq: string | null;
  recurrence_interval: number;
  recurrence_count: number | null;
  recurrence_until: string | null;
  series_id: string | null;
  assigned_to: string | null;
};

/** If user picks date only (no time), default to 8 AM local. */
export function combineDateTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr) return null;
  const time = timeStr || "08:00";
  const d = new Date(`${dateStr}T${time}:00`);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Split an ISO timestamp into local date (YYYY-MM-DD) and time (HH:MM) strings. */
export function splitLocalDateTime(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { date: "", time: "" };
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export function EditTaskDialog({
  task, members = [], onClose, onSaved,
}: {
  task: Task | null;
  unitId?: string;
  members?: UnitMember[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [assignedTo, setAssignedTo] = useState<string | null>(null);
  const [recurrence, setRecurrence] = useState<Recurrence>(EMPTY_RECURRENCE);
  const [saving, setSaving] = useState(false);
  const [pendingAction, setPendingAction] = useState<"edit" | "delete" | null>(null);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes ?? "");
    const { date, time } = splitLocalDateTime(task.due_at);
    setDueDate(date);
    setDueTime(time);
    setAssignedTo(task.assigned_to ?? null);
    setRecurrence({
      freq: (task.recurrence_freq as Recurrence["freq"]) ?? null,
      interval: task.recurrence_interval ?? 1,
      count: task.recurrence_count,
      until: task.recurrence_until,
    });
  }, [task]);

  if (!task) return null;

  const buildPatch = () => ({
    title: title.trim(),
    notes: notes.trim() || null,
    due_at: combineDateTime(dueDate, dueTime),
    assigned_to: assignedTo,
    recurrence_freq: recurrence.freq,
    recurrence_interval: recurrence.interval,
    recurrence_count: recurrence.count,
    recurrence_until: recurrence.until,
  });

  const saveSingle = async () => {
    if (!title.trim()) return toast.error("Title is required.");
    const patch = buildPatch();
    if (recurrence.freq && !patch.due_at) {
      return toast.error("Recurring tasks need a due date.");
    }
    setSaving(true);
    try {
      const update = {
        ...patch,
        ...(recurrence.freq && !task.series_id ? { series_id: crypto.randomUUID() } : {}),
      };
      const { error } = await supabase.from("reminders").update(update).eq("id", task.id);
      if (error) return toast.error(error.message);
      toast.success("Task updated");
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const saveWithScope = async (scope: RecurrenceScope) => {
    if (!title.trim()) return toast.error("Title is required.");
    setSaving(true);
    try {
      if (scope === "this") {
        const patch = buildPatch();
        const { error } = await supabase.from("reminders").update(patch).eq("id", task.id);
        if (error) return toast.error(error.message);
      } else {
        const patch: Record<string, unknown> = {
          title: title.trim(),
          notes: notes.trim() || null,
          assigned_to: assignedTo,
          recurrence_freq: recurrence.freq,
          recurrence_interval: recurrence.interval,
          recurrence_count: recurrence.count,
          recurrence_until: recurrence.until,
        };
        const { error } = await supabase.rpc("update_reminders_future", {
          _series: task.series_id!,
          _from: task.due_at ?? new Date().toISOString(),
          _patch: patch as never,
          _all: scope === "all",
        });
        if (error) return toast.error(error.message);
      }
      toast.success("Task updated");
      onSaved();
      setPendingAction(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const deleteSingle = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.rpc("soft_delete_reminder", { _id: task.id });
      if (error) return toast.error(error.message);
      const deletedId = task.id;
      const deletedTitle = task.title;
      onSaved();
      onClose();
      toast(`Deleted "${deletedTitle}"`, {
        action: {
          label: "Undo",
          onClick: async () => {
            const { error: rErr } = await supabase.rpc("restore_reminder", { _id: deletedId });
            if (rErr) return toast.error(rErr.message);
            onSaved();
          },
        },
      });
    } finally {
      setSaving(false);
    }
  };

  const deleteWithScope = async (scope: RecurrenceScope) => {
    setSaving(true);
    try {
      let err: { message: string } | null = null;
      if (scope === "this") {
        ({ error: err } = await supabase.rpc("soft_delete_reminder", { _id: task.id }) as never);
      } else if (scope === "future") {
        ({ error: err } = await supabase.rpc("soft_delete_reminders_future", {
          _series: task.series_id!,
          _from: task.due_at ?? new Date().toISOString(),
        }) as never);
      } else {
        ({ error: err } = await supabase.rpc("soft_delete_series_reminder", {
          _series: task.series_id!,
        }) as never);
      }
      if (err) return toast.error(err.message);
      toast.success("Deleted recurring task");
      onSaved();
      setPendingAction(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const onSaveClick = () => {
    if (task.series_id) setPendingAction("edit");
    else saveSingle();
  };

  const onDeleteClick = () => {
    if (task.series_id) setPendingAction("delete");
    else deleteSingle();
  };

  return (
    <>
      <Dialog open={!!task && pendingAction === null} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit task</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Notes (optional)</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Due date (optional)</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Time (defaults 08:00)</Label>
                <Input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} disabled={!dueDate} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Assignee (optional)</Label>
              <Select
                value={assignedTo ?? UNASSIGNED}
                onValueChange={(v) => setAssignedTo(v === UNASSIGNED ? null : v)}
              >
                <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.user_id} value={m.user_id}>{m.display_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <RecurrenceFields value={recurrence} onChange={setRecurrence} />
          </div>
          <DialogFooter className="sm:justify-between gap-2">
            <div className="flex gap-2">
              <Button variant="ghost" onClick={onClose}>Cancel</Button>
              <Button variant="secondary" onClick={onDeleteClick} disabled={saving}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            </div>
            <Button onClick={onSaveClick} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <RecurrenceScopeDialog
        open={pendingAction !== null}
        onOpenChange={(o) => { if (!o) setPendingAction(null); }}
        action={pendingAction ?? "edit"}
        onConfirm={pendingAction === "delete" ? deleteWithScope : saveWithScope}
      />
    </>
  );
}

