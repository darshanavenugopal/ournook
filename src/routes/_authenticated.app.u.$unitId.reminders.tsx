import { useEffect, useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Trash2, CheckSquare, Repeat } from "lucide-react";
import { RecurrenceFields } from "@/components/recurrence-fields";
import { RecurrenceScopeDialog, type RecurrenceScope } from "@/components/recurrence-scope-dialog";
import { EMPTY_RECURRENCE, describeRecurrence, type Recurrence } from "@/lib/recurrence";
import { toast } from "sonner";


export const Route = createFileRoute("/_authenticated/app/u/$unitId/reminders")({
  component: TasksPage,
});

type Task = {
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
};

/** If user picks date only (no time), default to 8 AM local. */
function combineDateTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr) return null;
  const time = timeStr || "08:00";
  // Treat as local time, then convert to ISO.
  const d = new Date(`${dateStr}T${time}:00`);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Split an ISO timestamp into local date (YYYY-MM-DD) and time (HH:MM) strings. */
function splitLocalDateTime(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { date: "", time: "" };
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function TasksPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/reminders" });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);
  const [recurrence, setRecurrence] = useState<Recurrence>(EMPTY_RECURRENCE);
  const [adding, setAdding] = useState(false);

  const { data: tasks = [] } = useQuery({
    queryKey: ["reminders", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reminders").select("*").eq("unit_id", unitId)
        .is("deleted_at", null)
        .order("due_at", { ascending: true, nullsFirst: false });
      if (error) throw error;
      return data as Task[];
    },
  });

  const open_ = tasks.filter((t) => !t.completed_at);
  const done = tasks.filter((t) => !!t.completed_at);

  const add = async () => {
    if (adding) return;
    if (!title.trim()) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const due_at = combineDateTime(dueDate, dueTime);
    if (recurrence.freq && !due_at) {
      return toast.error("Recurring tasks need a due date.");
    }
    setAdding(true);
    try {
      const seriesId = recurrence.freq ? crypto.randomUUID() : null;
      const { error } = await supabase.from("reminders").insert({
        unit_id: unitId, title: title.trim(),
        notes: notes.trim() || null,
        due_at, created_by: u.user.id,
        recurrence_freq: recurrence.freq,
        recurrence_interval: recurrence.interval,
        recurrence_count: recurrence.count,
        recurrence_until: recurrence.until,
        series_id: seriesId,
      });
      if (error) return toast.error(error.message);
      setTitle(""); setNotes(""); setDueDate(""); setDueTime("");
      setRecurrence(EMPTY_RECURRENCE); setOpen(false);
      qc.invalidateQueries({ queryKey: ["reminders", unitId] });
    } finally {
      setAdding(false);
    }
  };


  const toggleComplete = async (t: Task) => {
    const completed = !t.completed_at;
    const { error } = await supabase
      .from("reminders")
      .update({ completed_at: completed ? new Date().toISOString() : null })
      .eq("id", t.id);
    if (error) return toast.error(error.message);

    // Mirror to list item if linked.
    if (t.list_item_id) {
      await supabase.from("list_items").update({ checked: completed }).eq("id", t.list_item_id);
      qc.invalidateQueries({ queryKey: ["list-items"] });
    }
    qc.invalidateQueries({ queryKey: ["reminders", unitId] });
  };

  const [scopeTarget, setScopeTarget] = useState<Task | null>(null);
  const [editTarget, setEditTarget] = useState<Task | null>(null);

  const remove = async (t: Task) => {
    if (t.series_id) { setScopeTarget(t); return; }
    const { error } = await supabase.rpc("soft_delete_reminder", { _id: t.id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["reminders", unitId] });
    toast(`Deleted "${t.title}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rErr } = await supabase.rpc("restore_reminder", { _id: t.id });
          if (rErr) return toast.error(rErr.message);
          qc.invalidateQueries({ queryKey: ["reminders", unitId] });
        },
      },
    });
  };

  const removeWithScope = async (scope: RecurrenceScope) => {
    const t = scopeTarget; if (!t) return;
    let err: { message: string } | null = null;
    if (scope === "this") {
      ({ error: err } = await supabase.rpc("soft_delete_reminder", { _id: t.id }) as any);
    } else if (scope === "future") {
      ({ error: err } = await supabase.rpc("soft_delete_reminders_future", {
        _series: t.series_id!, _from: t.due_at ?? new Date().toISOString(),
      }) as any);
    } else {
      ({ error: err } = await supabase.rpc("soft_delete_series_reminder", { _series: t.series_id! }) as any);
    }

    setScopeTarget(null);
    if (err) return toast.error(err.message);
    qc.invalidateQueries({ queryKey: ["reminders", unitId] });
    toast(`Deleted recurring task`);
  };


  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4" /> Add task</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New task</DialogTitle></DialogHeader>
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
              <p className="text-xs text-muted-foreground">
                A task with a date becomes a reminder. Without a time we'll default to 8 AM local.
              </p>
              <RecurrenceFields value={recurrence} onChange={setRecurrence} />
            </div>
            <DialogFooter><Button onClick={add} disabled={adding}>{adding ? "Adding…" : "Add task"}</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {open_.length === 0 && done.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-12 text-center">
          <CheckSquare className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-muted-foreground">No tasks yet.</p>
        </div>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-sm font-medium text-muted-foreground">Open ({open_.length})</h2>
            {open_.map((t) => <TaskRow key={t.id} task={t} onToggle={toggleComplete} onDelete={remove} onEdit={setEditTarget} />)}
            {open_.length === 0 && <p className="text-sm text-muted-foreground">All done. 🎉</p>}
          </section>

          {done.length > 0 && (
            <section className="space-y-2">
              <button
                onClick={() => setShowCompleted((s) => !s)}
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {showCompleted ? "Hide" : "Show"} completed ({done.length})
              </button>
              {showCompleted && done.map((t) => <TaskRow key={t.id} task={t} onToggle={toggleComplete} onDelete={remove} onEdit={setEditTarget} />)}
            </section>
          )}
        </>
      )}
      <RecurrenceScopeDialog
        open={!!scopeTarget}
        onOpenChange={(o) => { if (!o) setScopeTarget(null); }}
        action="delete"
        onConfirm={removeWithScope}
      />
      <EditTaskDialog
        task={editTarget}
        unitId={unitId}
        onClose={() => setEditTarget(null)}
        onSaved={() => qc.invalidateQueries({ queryKey: ["reminders", unitId] })}
      />
    </div>
  );
}


function TaskRow({
  task, onToggle, onDelete, onEdit,
}: {
  task: Task;
  onToggle: (t: Task) => void;
  onDelete: (t: Task) => void;
  onEdit: (t: Task) => void;
}) {
  const done = !!task.completed_at;
  const rec = describeRecurrence({
    freq: task.recurrence_freq as Recurrence["freq"],
    interval: task.recurrence_interval,
    count: task.recurrence_count,
    until: task.recurrence_until,
  });
  return (
    <div className="flex items-start justify-between rounded-lg border border-border bg-card p-4 group">
      <div className="flex items-start gap-3 flex-1">
        <Checkbox checked={done} onCheckedChange={() => onToggle(task)} className="mt-1" />
        <button
          type="button"
          onClick={() => onEdit(task)}
          className="flex-1 text-left hover:opacity-80 transition-opacity"
        >
          <div className={`font-medium flex items-center gap-2 ${done ? "line-through text-muted-foreground" : ""}`}>
            {task.title}
            {rec && <Repeat className="h-3.5 w-3.5 text-primary" aria-label={rec} />}
            {task.list_item_id && (
              <span className="ml-2 text-[10px] uppercase tracking-wide text-muted-foreground">
                · from list
              </span>
            )}
          </div>
          {task.notes && <div className="text-sm text-muted-foreground whitespace-pre-wrap">{task.notes}</div>}
          {rec && <div className="mt-0.5 text-xs text-primary">{rec}</div>}
          {task.due_at && (
            <div className="mt-1 text-xs text-muted-foreground">
              Due {new Date(task.due_at).toLocaleString()}
            </div>
          )}
        </button>
      </div>
      <Button size="icon" variant="ghost" onClick={() => onDelete(task)} className="opacity-0 group-hover:opacity-100">
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

function EditTaskDialog({
  task, unitId, onClose, onSaved,
}: {
  task: Task | null;
  unitId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [recurrence, setRecurrence] = useState<Recurrence>(EMPTY_RECURRENCE);
  const [saving, setSaving] = useState(false);
  const [scopePending, setScopePending] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes ?? "");
    const { date, time } = splitLocalDateTime(task.due_at);
    setDueDate(date);
    setDueTime(time);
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
      const update: Record<string, unknown> = { ...patch };
      // If this task is becoming recurring for the first time, assign a series id.
      if (recurrence.freq && !task.series_id) {
        update.series_id = crypto.randomUUID();
      }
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
      setScopePending(false);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const onSaveClick = () => {
    if (task.series_id) setScopePending(true);
    else saveSingle();
  };

  return (
    <>
      <Dialog open={!!task && !scopePending} onOpenChange={(o) => { if (!o) onClose(); }}>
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
            <RecurrenceFields value={recurrence} onChange={setRecurrence} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button onClick={onSaveClick} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <RecurrenceScopeDialog
        open={scopePending}
        onOpenChange={(o) => { if (!o) setScopePending(false); }}
        action="edit"
        onConfirm={saveWithScope}
      />
    </>
  );
}
