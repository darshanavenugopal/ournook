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
import { format, parse, startOfWeek, getDay } from "date-fns";
import { enUS } from "date-fns/locale";
import { CalendarIcon, List as ListIcon, MapPin, Plus, Trash2, ArrowDownUp, Download, Share2 } from "lucide-react";
import { toast } from "sonner";
import { PlacesAutocomplete, type PlaceValue } from "@/components/places-autocomplete";
import { eventToIcs, eventsToIcs, downloadIcs } from "@/lib/ics";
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
};

const locales = { "en-US": enUS };
const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales });

function CalendarPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/calendar" });
  const qc = useQueryClient();
  const [mode, setMode] = useState<"list" | "calendar">("calendar");
  const [view, setView] = useState<View>("month");
  const [date, setDate] = useState(new Date());
  const [sortDesc, setSortDesc] = useState(false);
  const [editing, setEditing] = useState<EventRow | null>(null);
  const [open, setOpen] = useState(false);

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

  useEffect(() => {
    const ch = supabase
      .channel(`unit-events:${unitId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `unit_id=eq.${unitId}` },
        () => qc.invalidateQueries({ queryKey: ["events", unitId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [unitId, qc]);

  const calEvents = useMemo(
    () => events.map((e) => ({
      id: e.id, title: e.title,
      start: new Date(e.starts_at), end: new Date(e.ends_at),
      allDay: e.all_day, resource: e,
    })),
    [events],
  );

  const sorted = useMemo(
    () => [...events].sort((a, b) =>
      sortDesc
        ? +new Date(b.starts_at) - +new Date(a.starts_at)
        : +new Date(a.starts_at) - +new Date(b.starts_at),
    ),
    [events, sortDesc],
  );

  const remove = async (e: EventRow) => {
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

  const exportAll = () => {
    if (events.length === 0) return toast.error("No events to export.");
    const calName = unit?.name ? `${unit.name} Calendar` : "Calendar";
    const ics = eventsToIcs(events, calName);
    downloadIcs(`${unit?.name ?? "calendar"}.ics`, ics);
  };

  const shareOne = (e: EventRow) => {
    downloadIcs(e.title, eventToIcs(e));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-border bg-card p-0.5">
          <button
            onClick={() => setMode("calendar")}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-sm ${mode === "calendar" ? "bg-background shadow" : "text-muted-foreground"}`}
          >
            <CalendarIcon className="h-3.5 w-3.5" /> Calendar
          </button>
          <button
            onClick={() => setMode("list")}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-sm ${mode === "list" ? "bg-background shadow" : "text-muted-foreground"}`}
          >
            <ListIcon className="h-3.5 w-3.5" /> List
          </button>
        </div>
        <div className="flex items-center gap-2">
          {mode === "list" && (
            <Button variant="outline" size="sm" onClick={() => setSortDesc((s) => !s)}>
              <ArrowDownUp className="h-3.5 w-3.5" /> {sortDesc ? "Newest first" : "Oldest first"}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={exportAll} title="Download an .ics file you can import into Google, Apple, Outlook…">
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          <Button onClick={() => { setEditing(null); setOpen(true); }}>
            <Plus className="h-4 w-4" /> New event
          </Button>
        </div>
      </div>

      {mode === "calendar" ? (
        <div className="rounded-lg border border-border bg-card p-4" style={{ height: 640 }}>
          <BigCalendar
            localizer={localizer}
            events={calEvents}
            startAccessor="start"
            endAccessor="end"
            view={view}
            onView={setView}
            date={date}
            onNavigate={setDate}
            views={["month", "week", "day", "agenda"]}
            onSelectEvent={(ev) => { setEditing(ev.resource as EventRow); setOpen(true); }}
            style={{ height: "100%" }}
          />
        </div>
      ) : (
        <div className="space-y-2">
          {sorted.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-12 text-center">
              <CalendarIcon className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
              <p className="text-muted-foreground">No events yet.</p>
            </div>
          ) : (
            sorted.map((e) => (
              <button
                key={e.id}
                onClick={() => { setEditing(e); setOpen(true); }}
                className="w-full text-left rounded-lg border border-border bg-card p-4 hover:border-primary/50 group"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-medium">{e.title}</div>
                    <div className="text-sm text-muted-foreground">
                      {new Date(e.starts_at).toLocaleString()} → {new Date(e.ends_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </div>
                    {e.location_text && (
                      <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3" /> {e.location_text}
                      </div>
                    )}
                    {e.description && (
                      <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap">{e.description}</div>
                    )}
                  </div>
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(ev) => { ev.stopPropagation(); remove(e); }}
                    onKeyDown={(ev) => { if (ev.key === "Enter") { ev.stopPropagation(); remove(e); } }}
                    className="opacity-0 group-hover:opacity-100 cursor-pointer p-2 -m-2 rounded hover:bg-muted"
                  >
                    <Trash2 className="h-4 w-4" />
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      )}

      <EventDialog
        unitId={unitId}
        open={open}
        onOpenChange={setOpen}
        editing={editing}
        onSaved={() => qc.invalidateQueries({ queryKey: ["events", unitId] })}
        onDeleted={(e) => remove(e)}
        onShare={(e) => shareOne(e)}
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
  unitId, open, onOpenChange, editing, onSaved, onDeleted, onShare,
}: {
  unitId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: EventRow | null;
  onSaved: () => void;
  onDeleted: (e: EventRow) => void;
  onShare: (e: EventRow) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [place, setPlace] = useState<PlaceValue>({ text: "" });
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");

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
      setStarts(toLocalInputValue(editing.starts_at));
      setEnds(toLocalInputValue(editing.ends_at));
    } else if (open) {
      const now = new Date();
      const inHour = new Date(now.getTime() + 60 * 60 * 1000);
      setTitle(""); setDescription(""); setPlace({ text: "" });
      setStarts(toLocalInputValue(now.toISOString()));
      setEnds(toLocalInputValue(inHour.toISOString()));
    }
  }, [editing, open]);

  const save = async () => {
    if (!title.trim() || !starts || !ends) return toast.error("Title, start and end are required.");
    const startsISO = new Date(starts).toISOString();
    const endsISO = new Date(ends).toISOString();
    if (new Date(endsISO) <= new Date(startsISO)) return toast.error("End must be after start.");
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const payload = {
      unit_id: unitId,
      title: title.trim(),
      description: description.trim() || null,
      location_text: place.text.trim() || null,
      location_place_id: place.place_id ?? null,
      location_lat: place.lat ?? null,
      location_lng: place.lng ?? null,
      starts_at: startsISO,
      ends_at: endsISO,
    };
    const res = editing
      ? await supabase.from("events").update(payload).eq("id", editing.id)
      : await supabase.from("events").insert({ ...payload, created_by: u.user.id });
    if (res.error) return toast.error(res.error.message);
    onOpenChange(false);
    onSaved();
  };

  return (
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
            <Button onClick={save}>{editing ? "Save" : "Create"}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
