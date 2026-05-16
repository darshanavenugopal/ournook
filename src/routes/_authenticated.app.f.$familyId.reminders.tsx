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

export const Route = createFileRoute("/_authenticated/app/f/$familyId/reminders")({
  component: RemindersPage,
});

type Reminder = { id: string; title: string; notes: string | null; due_at: string | null; created_at: string };

function RemindersPage() {
  const { familyId } = useParams({ from: "/_authenticated/app/f/$familyId/reminders" });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [dueAt, setDueAt] = useState("");

  const { data: reminders = [] } = useQuery({
    queryKey: ["reminders", familyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reminders").select("*").eq("family_id", familyId)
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
      family_id: familyId, title: title.trim(),
      notes: notes.trim() || null,
      due_at: dueAt ? new Date(dueAt).toISOString() : null,
      created_by: u.user.id,
    });
    if (error) return toast.error(error.message);
    setTitle(""); setNotes(""); setDueAt(""); setOpen(false);
    qc.invalidateQueries({ queryKey: ["reminders", familyId] });
  };

  const remove = async (id: string) => {
    await supabase.from("reminders").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["reminders", familyId] });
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
              <Button size="icon" variant="ghost" onClick={() => remove(r.id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground text-center">
        Google &amp; Apple calendar sync is on the roadmap.
      </p>
    </div>
  );
}
