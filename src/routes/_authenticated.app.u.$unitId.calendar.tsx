import { useEffect, useMemo, useState } from "react";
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
import { Calendar as BigCalendar, dateFnsLocalizer, type View } from "react-big-calendar";
import { format, parse, startOfWeek, getDay, isSameDay } from "date-fns";
import { enUS } from "date-fns/locale";
import { CalendarIcon, CheckSquare, ChevronLeft, ChevronRight, List as ListIcon, MapPin, Plus, Trash2, History, Download, Share2, Repeat } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { PlacesAutocomplete, type PlaceValue } from "@/components/places-autocomplete";
import { eventToIcs, eventsToIcs, downloadIcs } from "@/lib/ics";
import { RecurrenceFields } from "@/components/recurrence-fields";
import { RecurrenceScopeDialog, type RecurrenceScope } from "@/components/recurrence-scope-dialog";
import { EMPTY_RECURRENCE, describeRecurrence, expandOccurrences, truncateRule, tailRule, addStep, needsScopeChoice, type Recurrence } from "@/lib/recurrence";
import { planDeleteFrom, planDeleteOneOff, type SeriesDeletePlan } from "@/lib/series-delete";
import { EditTaskDialog, type Task } from "@/components/edit-task-dialog";
import { SubscribeCalendarDialog } from "@/components/subscribe-calendar-dialog";
import { dayHeading, describeOccurrenceTime, groupByDay, selectListItems, type ListMode } from "@/lib/calendar-list";
import "react-big-calendar/lib/css/react-big-calendar.css";


export const Route = createFileRoute("/_authenticated/app/u/$unitId/calendar")({
  component: CalendarPage,
});

type EventRow = {
  id: string;
  title: string;
  description: string | null;
  location_text: string | null;
  location_place_id: string | null;
  location_lat: number | null;
  location_lng: number | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  recurrence_freq: string | null;
  recurrence_interval: number;
  recurrence_count: number | null;
  recurrence_until: string | null;
  series_id: string | null;
  is_template: boolean;
};

type ReminderRow = Task;

type CalItem =
  | { kind: "event"; id: string; title: string; start: Date; end: Date; allDay: boolean; resource: EventRow; occurrenceIndex: number; occurrenceStart: Date }
  | { kind: "task"; id: string; title: string; start: Date; end: Date; allDay: boolean; resource: ReminderRow };


const locales = { "en-US": enUS };
const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales });

function CalendarPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/calendar" });
  const qc = useQueryClient();
  const [mode, setMode] = useState<"list" | "calendar">("list");
  const [view, setView] = useState<View>("month");
  const [date, setDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [listMode, setListMode] = useState<ListMode>("upcoming");
  const [editing, setEditing] = useState<EventRow | null>(null);
  const [editingOcc, setEditingOcc] = useState<{ index: number; start: Date } | null>(null);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ event: EventRow; index: number; start: Date } | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);


  const { data: unit } = useQuery({
    queryKey: ["unit-name", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("units").select("name").eq("id", unitId).single();
      if (error) throw error;
      return data as { name: string };
    },
  });

  const { data: events = [] } = useQuery({
    queryKey: ["events", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("events").select("*").eq("unit_id", unitId)
        .is("deleted_at", null)
        .order("starts_at", { ascending: true });
      if (error) throw error;
      return data as EventRow[];
    },
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ["calendar-tasks", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reminders")
        .select("*")
        .eq("unit_id", unitId)
        .is("deleted_at", null)
        .not("due_at", "is", null);
      if (error) throw error;
      return data as ReminderRow[];
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel(`unit-cal:${unitId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `unit_id=eq.${unitId}` },
        () => qc.invalidateQueries({ queryKey: ["events", unitId] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "reminders", filter: `unit_id=eq.${unitId}` },
        () => qc.invalidateQueries({ queryKey: ["calendar-tasks", unitId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [unitId, qc]);

  const calItems: CalItem[] = useMemo(() => {
    const rangeStart = new Date(date.getFullYear() - 1, 0, 1);
    const rangeEnd = new Date(date.getFullYear() + 2, 11, 31);
    const evItems: CalItem[] = [];
    for (const e of events) {
      const rec: Recurrence = {
        freq: e.recurrence_freq as Recurrence["freq"],
        interval: e.recurrence_interval,
        count: e.recurrence_count,
        until: e.recurrence_until,
      };
      const occs = expandOccurrences(
        new Date(e.starts_at), new Date(e.ends_at),
        rec, rangeStart, rangeEnd,
      );
      for (const o of occs) {
        evItems.push({
          kind: "event",
          id: o.index === 0 ? e.id : `${e.id}::${o.index}`,
          title: e.title, start: o.start, end: o.end,
          allDay: e.all_day, resource: e,
          occurrenceIndex: o.index, occurrenceStart: o.start,
        });
      }

    }
    const taskItems: CalItem[] = tasks
      .filter((t) => t.due_at)
      .map((t) => {
        const d = new Date(t.due_at as string);
        return {
          kind: "task", id: t.id,
          title: `✓ ${t.title}${t.completed_at ? " (done)" : ""}`,
          start: d, end: d, allDay: false, resource: t,
        };
      });
    return [...evItems, ...taskItems];
  }, [events, tasks, date]);

  // Date -> count of items, for badge in month cell header
  const countsByDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of calItems) {
      const key = format(it.start, "yyyy-MM-dd");
      m.set(key, (m.get(key) ?? 0) + 1);
    }
    return m;
  }, [calItems]);

  const itemsForSelectedDay = useMemo(() => {
    if (!selectedDay) return [];
    return calItems
      .filter((it) => isSameDay(it.start, selectedDay))
      .sort((a, b) => +a.start - +b.start);
  }, [calItems, selectedDay]);

  const LIST_HORIZON_MONTHS = 6;
  const listHorizonEnd = useMemo(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + LIST_HORIZON_MONTHS);
    return d;
  }, []);
  const sortedList = useMemo(
    () => selectListItems(calItems, listMode, new Date(), listHorizonEnd),
    [calItems, listMode, listHorizonEnd],
  );
  const listTruncated = listMode === "upcoming" && calItems.some((it) => it.start > listHorizonEnd);

  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(sortedList.length / pageSize));
  useEffect(() => {
    if (page > pageCount) setPage(1);
  }, [pageCount, page]);
  useEffect(() => { setPage(1); }, [pageSize, listMode]);
  const pagedGroups = useMemo(
    () => groupByDay(sortedList.slice((page - 1) * pageSize, page * pageSize)),
    [sortedList, page, pageSize],
  );
  const firstShown = sortedList.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastShown = Math.min(page * pageSize, sortedList.length);

  const remove = async (e: EventRow, occIndex = 0, occStart?: Date) => {
    if (e.series_id) {
      setDeleteTarget({ event: e, index: occIndex, start: occStart ?? new Date(e.starts_at) });
      return;
    }
    const { error } = await supabase.rpc("soft_delete_event", { _id: e.id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["events", unitId] });
    toast(`Deleted "${e.title}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rErr } = await supabase.rpc("restore_event", { _id: e.id });
          if (rErr) return toast.error(rErr.message);
          qc.invalidateQueries({ queryKey: ["events", unitId] });
        },
      },
    });
  };

  const rec = (e: EventRow): Recurrence => ({
    freq: e.recurrence_freq as Recurrence["freq"],
    interval: e.recurrence_interval,
    count: e.recurrence_count,
    until: e.recurrence_until,
  });

  const removeEventWithScope = async (scope: RecurrenceScope) => {
    const t = deleteTarget; if (!t) return;
    setDeleteTarget(null);
    const { event: e, index, start } = t;
    const applyPlan = async (plan: SeriesDeletePlan) => {
      for (const { id, patch } of plan.truncate) {
        const { error } = await supabase.from("events").update(patch).eq("id", id);
        if (error) return error;
      }
      for (const id of plan.softDelete) {
        const { error } = await supabase.rpc("soft_delete_event", { _id: id });
        if (error) return error;
      }
      return null;
    };
    if (scope === "all") {
      const { error } = await supabase.rpc("soft_delete_series_event", { _series: e.series_id! });
      if (error) return toast.error(error.message);
    } else if (scope === "future") {
      // Every row of the series from this occurrence on, including one-offs
      // and segments split off by earlier edits.
      const siblings = events.filter((x) => x.series_id === e.series_id);
      const err = await applyPlan(planDeleteFrom(siblings, start));
      if (err) return toast.error(err.message);
    } else if (!e.recurrence_freq) {
      // An occurrence edited on its own is a one-off row; truncating its
      // (absent) rule does nothing, so delete the row itself.
      const err = await applyPlan(planDeleteOneOff(e));
      if (err) return toast.error(err.message);
    } else {
      // Truncate original to end before this occurrence
      const trunc = truncateRule(rec(e), index, start);
      const { error: uErr } = await supabase.from("events").update(trunc).eq("id", e.id);
      if (uErr) return toast.error(uErr.message);

      // Create a new tail template starting at next occurrence
      const r = rec(e);
      if (r.freq) {
        const nextStart = addStep(start, r.freq, r.interval);
        const tail = tailRule(r, index + 1);
        if ((tail.recurrence_count ?? 1) > 0) {
          const duration = new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime();
          const { data: u } = await supabase.auth.getUser();
          await supabase.from("events").insert({
            unit_id: unitId, created_by: u.user!.id,
            title: e.title, description: e.description,
            location_text: e.location_text, location_place_id: e.location_place_id,
            location_lat: e.location_lat, location_lng: e.location_lng,
            all_day: e.all_day,
            starts_at: nextStart.toISOString(),
            ends_at: new Date(nextStart.getTime() + duration).toISOString(),
            recurrence_freq: r.freq, recurrence_interval: r.interval,
            recurrence_count: tail.recurrence_count, recurrence_until: tail.recurrence_until,
            series_id: e.series_id,
          });
        }
      }
    }
    qc.invalidateQueries({ queryKey: ["events", unitId] });
    toast("Updated recurring event");
  };



  const exportAll = () => {
    if (events.length === 0) return toast.error("No events to export.");
    const calName = unit?.name ? `${unit.name} Calendar` : "Calendar";
    const ics = eventsToIcs(events, calName);
    downloadIcs(`${unit?.name ?? "calendar"}.ics`, ics);
  };

  const shareOne = (e: EventRow) => {
    downloadIcs(e.title, eventToIcs(e));
  };

  const openItem = (it: CalItem) => {
    if (it.kind === "event") {
      setEditing(it.resource);
      setEditingOcc({ index: it.occurrenceIndex, start: it.occurrenceStart });
      setOpen(true);
    } else {
      setEditingTask(it.resource);
    }
  };


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-border bg-card p-0.5">
          <button
            onClick={() => setMode("list")}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-sm ${mode === "list" ? "bg-background shadow" : "text-muted-foreground"}`}
          >
            <ListIcon className="h-3.5 w-3.5" /> List
          </button>
          <button
            onClick={() => setMode("calendar")}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-sm ${mode === "calendar" ? "bg-background shadow" : "text-muted-foreground"}`}
          >
            <CalendarIcon className="h-3.5 w-3.5" /> Calendar
          </button>
        </div>
        <div className="flex items-center gap-2">
          {mode === "list" && (
            <Button
              variant={listMode === "past" ? "secondary" : "outline"}
              size="sm"
              aria-pressed={listMode === "past"}
              onClick={() => setListMode((m) => (m === "past" ? "upcoming" : "past"))}
            >
              <History className="h-3.5 w-3.5" /> {listMode === "past" ? "Back to upcoming" : "Show past"}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={exportAll} title="Download an .ics file you can import into Google, Apple, Outlook…">
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          <SubscribeCalendarDialog unitName={unit?.name} />
          <Button onClick={() => { setEditing(null); setOpen(true); }}>
            <Plus className="h-4 w-4" /> New event
          </Button>
        </div>
      </div>

      {mode === "calendar" ? (
        <>
          <div className="rounded-lg border border-border bg-card p-4" style={{ height: 640 }}>
            <BigCalendar
              localizer={localizer}
              events={calItems}
              startAccessor="start"
              endAccessor="end"
              view={view}
              onView={setView}
              date={date}
              onNavigate={setDate}
              views={["month", "week", "day", "agenda"]}
              onSelectEvent={(ev) => openItem(ev as CalItem)}
              selectable
              onSelectSlot={(slot) => setSelectedDay(slot.start as Date)}
              onDrillDown={(d) => setSelectedDay(d)}
              onShowMore={(_evs, d) => setSelectedDay(d)}
              eventPropGetter={(ev) => {
                const it = ev as CalItem;
                if (it.kind === "task") {
                  return { style: { backgroundColor: "hsl(var(--primary))", borderColor: "hsl(var(--primary))" } };
                }
                return {};
              }}
              components={{
                dateCellWrapper: ({ value, children }: { value: Date; children: React.ReactNode }) => (
                  <div
                    className="rbc-day-bg"
                    onClick={() => setSelectedDay(value)}
                    style={{ cursor: "pointer", flex: 1 }}
                  >
                    {children}
                  </div>
                ),
                month: {
                  dateHeader: ({ date: d, label }: { date: Date; label: string }) => {
                    const count = countsByDay.get(format(d, "yyyy-MM-dd")) ?? 0;
                    const isSelected = selectedDay && isSameDay(d, selectedDay);
                    return (
                      <button
                        type="button"
                        onClick={() => setSelectedDay(d)}
                        className={`inline-flex items-center gap-1 rounded px-1 ${isSelected ? "bg-primary text-primary-foreground" : ""}`}
                      >
                        <span>{label}</span>
                        {count > 0 && (
                          <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  },
                },
              }}
              style={{ height: "100%" }}
            />
          </div>

          <Dialog open={!!selectedDay} onOpenChange={(o) => { if (!o) setSelectedDay(null); }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {selectedDay ? format(selectedDay, "EEE, dd-MMM-yy") : ""}
                </DialogTitle>
              </DialogHeader>
              {itemsForSelectedDay.length === 0 ? (
                <p className="text-sm text-muted-foreground">No events or tasks on this date.</p>
              ) : (
                <ul className="space-y-1.5 max-h-[60vh] overflow-y-auto">
                  {itemsForSelectedDay.map((it) => (
                    <li key={`${it.kind}-${it.id}`}>
                      <button
                        onClick={() => { openItem(it); setSelectedDay(null); }}
                        className="w-full text-left rounded-md border border-border bg-background px-3 py-2 hover:border-primary/50 flex items-center gap-2"
                      >
                        {it.kind === "task" ? (
                          <CheckSquare className="h-3.5 w-3.5 text-primary shrink-0" />
                        ) : (
                          <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        )}
                        <span className="flex-1 truncate text-sm">{it.title}</span>
                        <span className="text-xs text-muted-foreground">
                          {it.allDay ? "All day" : format(it.start, "h:mm a")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <div className="space-y-2">
          {sortedList.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-12 text-center">
              <CalendarIcon className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-muted-foreground">
                {listMode === "past" ? "No past events or tasks." : "Nothing coming up."}
              </p>
            </div>
          ) : (
            pagedGroups.map((g) => (
              <section key={g.key} className="space-y-2">
                <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {dayHeading(g.day, new Date())}
                </h3>
                {g.items.map((it) => (
                  <button
                    key={`${it.kind}-${it.id}`}
                    onClick={() => openItem(it)}
                    className="w-full text-left rounded-lg border border-border bg-card p-4 hover:border-primary/50 group"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-medium">
                          {it.kind === "task" ? (
                            <CheckSquare className="h-3.5 w-3.5 text-primary shrink-0" />
                          ) : (
                            <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          )}
                          <span className="truncate">{it.kind === "task" ? it.resource.title : it.resource.title}</span>
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {it.kind === "event"
                            ? describeOccurrenceTime(it.start, it.end, it.allDay)
                            : `Due ${format(it.start, "h:mm a")}${it.resource.completed_at ? " · done" : ""}`}
                        </div>
                        {it.kind === "event" && it.resource.location_text && (
                          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3" /> {it.resource.location_text}
                          </div>
                        )}
                        {it.kind === "event" && it.resource.description && (
                          <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap">{it.resource.description}</div>
                        )}
                        {it.kind === "task" && it.resource.notes && (
                          <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap">{it.resource.notes}</div>
                        )}
                      </div>
                      {it.kind === "event" && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(ev) => { ev.stopPropagation(); remove(it.resource, it.occurrenceIndex, it.occurrenceStart); }}
                          onKeyDown={(ev) => { if (ev.key === "Enter") { ev.stopPropagation(); remove(it.resource, it.occurrenceIndex, it.occurrenceStart); } }}
                          className="opacity-0 group-hover:opacity-100 cursor-pointer p-2 -m-2 rounded hover:bg-muted shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </section>
            ))
          )}
          {sortedList.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Showing {firstShown}–{lastShown} of {sortedList.length}</span>
                <span className="hidden sm:inline">·</span>
                <span className="flex items-center gap-1.5">
                  <span>Per page</span>
                  <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                    <SelectTrigger className="h-8 w-[72px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[10, 25, 50, 100].map((n) => (
                        <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </span>
              </div>
              {pageCount > 1 && (
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </Button>
                  <span className="text-sm text-muted-foreground">Page {page} of {pageCount}</span>
                  <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          )}
          {listTruncated && (
            <p className="text-xs text-muted-foreground pt-1">
              Showing the next 6 months. Switch to Calendar view for later dates.
            </p>
          )}
        </div>
      )}

      <EventDialog
        unitId={unitId}
        open={open}
        onOpenChange={setOpen}
        editing={editing}
        editingOccurrence={editingOcc}
        onSaved={() => qc.invalidateQueries({ queryKey: ["events", unitId] })}
        onDeleted={(e) => remove(e, editingOcc?.index ?? 0, editingOcc?.start)}
        onShare={(e) => shareOne(e)}
      />

      <RecurrenceScopeDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        action="delete"
        onConfirm={removeEventWithScope}
      />
      <EditTaskDialog
        task={editingTask}
        unitId={unitId}
        onClose={() => setEditingTask(null)}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: ["calendar-tasks", unitId] });
          qc.invalidateQueries({ queryKey: ["reminders", unitId] });
        }}
      />
    </div>
  );
}


function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function EventDialog({
  unitId, open, onOpenChange, editing, editingOccurrence, onSaved, onDeleted, onShare,
}: {
  unitId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: EventRow | null;
  editingOccurrence: { index: number; start: Date } | null;
  onSaved: () => void;
  onDeleted: (e: EventRow) => void;
  onShare: (e: EventRow) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [place, setPlace] = useState<PlaceValue>({ text: "" });
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [recurrence, setRecurrence] = useState<Recurrence>(EMPTY_RECURRENCE);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) {
      setTitle(editing.title);
      setDescription(editing.description ?? "");
      setPlace({
        text: editing.location_text ?? "",
        place_id: editing.location_place_id ?? undefined,
        lat: editing.location_lat ?? undefined,
        lng: editing.location_lng ?? undefined,
      });
      // Pre-fill with the clicked occurrence's start/end, not the template's.
      const occStart = editingOccurrence?.start ?? new Date(editing.starts_at);
      const duration = new Date(editing.ends_at).getTime() - new Date(editing.starts_at).getTime();
      const occEnd = new Date(occStart.getTime() + duration);
      setStarts(toLocalInputValue(occStart.toISOString()));
      setEnds(toLocalInputValue(occEnd.toISOString()));
      setRecurrence({
        freq: editing.recurrence_freq as Recurrence["freq"],
        interval: editing.recurrence_interval,
        count: editing.recurrence_count,
        until: editing.recurrence_until,
      });
    } else if (open) {
      const now = new Date();
      const inHour = new Date(now.getTime() + 60 * 60 * 1000);
      setTitle(""); setDescription(""); setPlace({ text: "" });
      setStarts(toLocalInputValue(now.toISOString()));
      setEnds(toLocalInputValue(inHour.toISOString()));
      setRecurrence(EMPTY_RECURRENCE);
    }
  }, [editing, editingOccurrence, open]);

  const buildPayload = (startsISO: string, endsISO: string, rec: Recurrence, seriesId: string | null) => ({
    unit_id: unitId,
    title: title.trim(),
    description: description.trim() || null,
    location_text: place.text.trim() || null,
    location_place_id: place.place_id ?? null,
    location_lat: place.lat ?? null,
    location_lng: place.lng ?? null,
    starts_at: startsISO,
    ends_at: endsISO,
    recurrence_freq: rec.freq,
    recurrence_interval: rec.interval,
    recurrence_count: rec.count,
    recurrence_until: rec.until,
    series_id: seriesId,
  });

  const validate = (): { startsISO: string; endsISO: string } | null => {
    if (!title.trim() || !starts || !ends) { toast.error("Title, start and end are required."); return null; }
    const startsISO = new Date(starts).toISOString();
    const endsISO = new Date(ends).toISOString();
    if (new Date(endsISO) <= new Date(startsISO)) { toast.error("End must be after start."); return null; }
    return { startsISO, endsISO };
  };

  const save = async () => {
    if (saving) return;
    const v = validate(); if (!v) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    // Show scope picker for recurring edits. An occurrence already edited on
    // its own is a one-off row with no rule; the split-and-restart logic in
    // saveWithScope would leave it in place and add a copy, so save it directly.
    if (editing && needsScopeChoice(editing)) {
      setScopeOpen(true);
      return;
    }
    setSaving(true);
    try {
      const seriesId = editing?.series_id ?? (recurrence.freq ? crypto.randomUUID() : null);
      const payload = buildPayload(v.startsISO, v.endsISO, recurrence, seriesId);
      const res = editing
        ? await supabase.from("events").update(payload).eq("id", editing.id)
        : await supabase.from("events").insert({ ...payload, created_by: u.user.id });
      if (res.error) return toast.error(res.error.message);
      onOpenChange(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  };


  const saveWithScope = async (scope: RecurrenceScope) => {
    if (saving) return;
    const v = validate(); if (!v || !editing) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    setSaving(true);
    try {
    const seriesId = editing.series_id!;
    const occIndex = editingOccurrence?.index ?? 0;
    const occStart = editingOccurrence?.start ?? new Date(editing.starts_at);
    const origRec: Recurrence = {
      freq: editing.recurrence_freq as Recurrence["freq"],
      interval: editing.recurrence_interval,
      count: editing.recurrence_count,
      until: editing.recurrence_until,
    };

    if (scope === "all") {
      // Update the template in place. Keep the original template's starts_at as the anchor;
      // only carry the new duration from the form.
      const duration = new Date(v.endsISO).getTime() - new Date(v.startsISO).getTime();
      const newEnds = new Date(new Date(editing.starts_at).getTime() + duration).toISOString();
      const payload = buildPayload(editing.starts_at, newEnds, recurrence, seriesId);
      const { error } = await supabase.from("events").update(payload).eq("id", editing.id);
      if (error) return toast.error(error.message);
    } else {
      // Truncate the original template to end before this occurrence
      const trunc = truncateRule(origRec, occIndex, occStart);
      const { error: tErr } = await supabase.from("events").update(trunc).eq("id", editing.id);
      if (tErr) return toast.error(tErr.message);

      if (scope === "future") {
        // New tail template starting at the clicked occurrence with edited values
        const tail = tailRule(origRec, occIndex);
        const tailRec: Recurrence = {
          ...recurrence,
          count: recurrence.count ?? tail.recurrence_count,
          until: recurrence.until ?? tail.recurrence_until,
        };
        const payload = buildPayload(v.startsISO, v.endsISO, tailRec, seriesId);
        const { error } = await supabase.from("events").insert({ ...payload, created_by: u.user.id });
        if (error) return toast.error(error.message);
      } else {
        // "this" — insert standalone override + restart series after this one
        const overridePayload = buildPayload(
          v.startsISO, v.endsISO,
          { freq: null, interval: 1, count: null, until: null },
          seriesId,
        );
        const { error: oErr } = await supabase.from("events").insert({ ...overridePayload, created_by: u.user.id });
        if (oErr) return toast.error(oErr.message);

        // Restart the original series at the NEXT occurrence with original payload + tail rule
        if (origRec.freq) {
          const nextStart = addStep(occStart, origRec.freq, origRec.interval);
          const tail = tailRule(origRec, occIndex + 1);
          if ((tail.recurrence_count ?? 1) > 0) {
            const duration = new Date(editing.ends_at).getTime() - new Date(editing.starts_at).getTime();
            const tailPayload = {
              unit_id: unitId,
              title: editing.title,
              description: editing.description,
              location_text: editing.location_text,
              location_place_id: editing.location_place_id,
              location_lat: editing.location_lat,
              location_lng: editing.location_lng,
              all_day: editing.all_day,
              starts_at: nextStart.toISOString(),
              ends_at: new Date(nextStart.getTime() + duration).toISOString(),
              recurrence_freq: origRec.freq,
              recurrence_interval: origRec.interval,
              recurrence_count: tail.recurrence_count,
              recurrence_until: tail.recurrence_until,
              series_id: seriesId,
              created_by: u.user.id,
            };
            const { error: rErr } = await supabase.from("events").insert(tailPayload);
            if (rErr) return toast.error(rErr.message);
          }
        }
      }
    }
    setScopeOpen(false);
    onOpenChange(false);
    onSaved();
    } finally {
      setSaving(false);
    }
  };


  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editing ? "Edit event" : "New event"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
            </div>
            <div className="space-y-1.5">
              <Label>Location</Label>
              <PlacesAutocomplete value={place} onChange={setPlace} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Starts</Label>
                <Input type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Ends</Label>
                <Input type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
              </div>
            </div>
            <RecurrenceFields value={recurrence} onChange={setRecurrence} />
          </div>
          <DialogFooter className="flex justify-between sm:justify-between gap-2">
            {editing ? (
              <Button variant="ghost" onClick={() => { onOpenChange(false); onDeleted(editing); }}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              {editing && (
                <Button variant="outline" onClick={() => onShare(editing)} title="Download .ics — add to Google, Apple, Outlook…">
                  <Share2 className="h-4 w-4" /> Share
                </Button>
              )}
              <Button onClick={save} disabled={saving}>{saving ? "Saving…" : editing ? "Save" : "Create"}</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <RecurrenceScopeDialog
        open={scopeOpen}
        onOpenChange={setScopeOpen}
        action="edit"
        onConfirm={saveWithScope}
      />
    </>
  );
}
