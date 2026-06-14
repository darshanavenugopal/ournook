import { useEffect, useMemo, useState } from "react";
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
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { Plus, Trash2, CheckSquare, Repeat, ChevronLeft, ChevronRight } from "lucide-react";
import { RecurrenceFields } from "@/components/recurrence-fields";
import { RecurrenceScopeDialog, type RecurrenceScope } from "@/components/recurrence-scope-dialog";
import { EMPTY_RECURRENCE, describeRecurrence, type Recurrence } from "@/lib/recurrence";
import { EditTaskDialog, combineDateTime, type Task, type UnitMember } from "@/components/edit-task-dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { format } from "date-fns";

const UNASSIGNED = "__unassigned__";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/reminders")({
  component: TasksPage,
});

function TasksPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/reminders" });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [assignedTo, setAssignedTo] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [recurrence, setRecurrence] = useState<Recurrence>(EMPTY_RECURRENCE);
  const [adding, setAdding] = useState(false);
  const [assigneeFilters, setAssigneeFilters] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState(10);
  const [openPage, setOpenPage] = useState(1);
  const [donePage, setDonePage] = useState(1);

  useEffect(() => { setOpenPage(1); setDonePage(1); }, [pageSize, assigneeFilters]);

  const { data: currentUserId } = useQuery({
    queryKey: ["currentUserId"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      return data.user?.id ?? null;
    },
  });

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

  const { data: members = [] } = useQuery({
    queryKey: ["members", unitId],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("unit_members").select("user_id").eq("unit_id", unitId);
      if (error) throw error;
      const ids = (rows ?? []).map((r) => r.user_id);
      if (ids.length === 0) return [] as UnitMember[];
      const { data: profiles, error: pErr } = await supabase
        .from("profiles").select("id, display_name, email").in("id", ids);
      if (pErr) throw pErr;
      const byId = new Map(profiles?.map((p) => [p.id, p]) ?? []);
      return ids.map((id) => {
        const p = byId.get(id);
        return {
          user_id: id,
          display_name: p?.display_name ?? p?.email ?? "Unknown",
        };
      }) as UnitMember[];
    },
  });

  const memberById = new Map(members.map((m) => [m.user_id, m]));

  const toggleAssigneeFilter = (value: string) => {
    setAssigneeFilters((prev) =>
      prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]
    );
  };

  const filteredTasks = tasks.filter((t) => {
    if (assigneeFilters.length === 0) return true;
    const key = t.assigned_to ?? UNASSIGNED;
    return assigneeFilters.includes(key);
  });

  const open_ = filteredTasks.filter((t) => !t.completed_at);
  const done = filteredTasks.filter((t) => !!t.completed_at);

  const openPageCount = Math.max(1, Math.ceil(open_.length / pageSize));
  const donePageCount = Math.max(1, Math.ceil(done.length / pageSize));
  const currentOpenPage = Math.min(openPage, openPageCount);
  const currentDonePage = Math.min(donePage, donePageCount);
  const pagedOpen = useMemo(
    () => open_.slice((currentOpenPage - 1) * pageSize, currentOpenPage * pageSize),
    [open_, currentOpenPage, pageSize],
  );
  const pagedDone = useMemo(
    () => done.slice((currentDonePage - 1) * pageSize, currentDonePage * pageSize),
    [done, currentDonePage, pageSize],
  );
  const openFirst = open_.length === 0 ? 0 : (currentOpenPage - 1) * pageSize + 1;
  const openLast = Math.min(currentOpenPage * pageSize, open_.length);
  const doneFirst = done.length === 0 ? 0 : (currentDonePage - 1) * pageSize + 1;
  const doneLast = Math.min(currentDonePage * pageSize, done.length);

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
        assigned_to: assignedTo,
        recurrence_freq: recurrence.freq,
        recurrence_interval: recurrence.interval,
        recurrence_count: recurrence.count,
        recurrence_until: recurrence.until,
        series_id: seriesId,
      });
      if (error) return toast.error(error.message);
      setTitle(""); setNotes(""); setDueDate(""); setDueTime("");
      setAssignedTo(null);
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
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 w-[180px] justify-between text-sm font-normal">
                <span className="truncate">
                  {(() => {
                    if (assigneeFilters.length === 0) return "All assignees";
                    if (assigneeFilters.length === 1) {
                      const v = assigneeFilters[0];
                      if (v === UNASSIGNED) return "Unassigned";
                      if (v === currentUserId) return "Me";
                      return memberById.get(v)?.display_name ?? "1 assignee";
                    }
                    return `${assigneeFilters.length} assignees`;
                  })()}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-2" align="start">
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                onClick={() => setAssigneeFilters([])}
              >
                <span className={cn("text-xs", assigneeFilters.length === 0 ? "text-foreground" : "text-muted-foreground")}>
                  All assignees
                </span>
              </button>
              <div className="my-1 h-px bg-border" />
              <div className="max-h-64 overflow-y-auto">
                {currentUserId && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                    <Checkbox
                      checked={assigneeFilters.includes(currentUserId)}
                      onCheckedChange={() => toggleAssigneeFilter(currentUserId)}
                    />
                    <span>Me</span>
                  </label>
                )}
                {members
                  .filter((m) => m.user_id !== currentUserId)
                  .map((m) => (
                    <label key={m.user_id} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                      <Checkbox
                        checked={assigneeFilters.includes(m.user_id)}
                        onCheckedChange={() => toggleAssigneeFilter(m.user_id)}
                      />
                      <span className="truncate">{m.display_name}</span>
                    </label>
                  ))}
                <label className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent">
                  <Checkbox
                    checked={assigneeFilters.includes(UNASSIGNED)}
                    onCheckedChange={() => toggleAssigneeFilter(UNASSIGNED)}
                  />
                  <span>Unassigned</span>
                </label>
              </div>
              <div className="my-1 h-px bg-border" />
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 flex-1 text-xs"
                  onClick={() => {
                    const all = members.map((m) => m.user_id);
                    setAssigneeFilters([...all, UNASSIGNED]);
                  }}
                >
                  Select all
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 flex-1 text-xs"
                  onClick={() => setAssigneeFilters([])}
                >
                  Clear
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        </div>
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
          <p className="text-muted-foreground">
            {assigneeFilters.length === 0 ? "No tasks yet." : "No tasks match this filter."}
          </p>
        </div>
      ) : (
        <>
          <section className="space-y-2">
            <h2 className="text-sm font-medium text-muted-foreground">Open ({open_.length})</h2>
            {pagedOpen.map((t) => <TaskRow key={t.id} task={t} memberById={memberById} onToggle={toggleComplete} onDelete={remove} onEdit={setEditTarget} />)}
            {open_.length === 0 && <p className="text-sm text-muted-foreground">All done. 🎉</p>}
            {open_.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-3">
                  <p className="text-xs text-muted-foreground">
                    Showing {openFirst}–{openLast} of {open_.length}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Per page</span>
                    <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                      <SelectTrigger className="h-8 w-[72px] text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[10, 25, 50, 100].map((n) => (
                          <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {openPageCount > 1 && (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" disabled={currentOpenPage <= 1} onClick={() => setOpenPage(currentOpenPage - 1)}>
                      <ChevronLeft className="h-3.5 w-3.5" /> Prev
                    </Button>
                    <span className="text-xs text-muted-foreground">Page {currentOpenPage} of {openPageCount}</span>
                    <Button size="sm" variant="outline" disabled={currentOpenPage >= openPageCount} onClick={() => setOpenPage(currentOpenPage + 1)}>
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>

          {done.length > 0 && (
            <section className="space-y-2">
              <button
                onClick={() => setShowCompleted((s) => !s)}
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {showCompleted ? "Hide" : "Show"} completed ({done.length})
              </button>
              {showCompleted && pagedDone.map((t) => <TaskRow key={t.id} task={t} memberById={memberById} onToggle={toggleComplete} onDelete={remove} onEdit={setEditTarget} />)}
              {showCompleted && done.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <p className="text-xs text-muted-foreground">
                    Showing {doneFirst}–{doneLast} of {done.length}
                  </p>
                  {donePageCount > 1 && (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" disabled={currentDonePage <= 1} onClick={() => setDonePage(currentDonePage - 1)}>
                        <ChevronLeft className="h-3.5 w-3.5" /> Prev
                      </Button>
                      <span className="text-xs text-muted-foreground">Page {currentDonePage} of {donePageCount}</span>
                      <Button size="sm" variant="outline" disabled={currentDonePage >= donePageCount} onClick={() => setDonePage(currentDonePage + 1)}>
                        Next <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              )}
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
        members={members}
        onClose={() => setEditTarget(null)}
        onSaved={() => qc.invalidateQueries({ queryKey: ["reminders", unitId] })}
      />
    </div>
  );
}


function TaskRow({
  task, memberById, onToggle, onDelete, onEdit,
}: {
  task: Task;
  memberById: Map<string, UnitMember>;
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
  const assignee = task.assigned_to ? memberById.get(task.assigned_to) : null;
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
              Due {format(new Date(task.due_at), "dd-MMM-yy, h:mm a")}
            </div>
          )}
          {assignee && (
            <div className="mt-1 text-xs text-muted-foreground">
              Assigned to {assignee.display_name}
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
