import { useEffect, useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Trash2, ChevronRight, ChevronDown } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/lists")({
  component: ListsPage,
});

type List = { id: string; title: string; created_at: string };
type Item = { id: string; list_id: string; content: string; checked: boolean; created_at: string };

function ListsPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/lists" });
  const qc = useQueryClient();
  const [newListTitle, setNewListTitle] = useState("");

  const { data: lists = [] } = useQuery({
    queryKey: ["lists", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lists").select("*").eq("unit_id", unitId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as List[];
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel(`unit:${unitId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "list_items", filter: `unit_id=eq.${unitId}` },
        () => qc.invalidateQueries({ queryKey: ["list-items"] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "lists", filter: `unit_id=eq.${unitId}` },
        () => qc.invalidateQueries({ queryKey: ["lists", unitId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [unitId, qc]);

  const createList = async () => {
    if (!newListTitle.trim()) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { error } = await supabase.from("lists").insert({
      unit_id: unitId, title: newListTitle.trim(), created_by: u.user.id,
    });
    if (error) return toast.error(error.message);
    setNewListTitle("");
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        <Input
          placeholder="New list name…"
          value={newListTitle}
          onChange={(e) => setNewListTitle(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && createList()}
        />
        <Button onClick={createList} disabled={!newListTitle.trim()}>
          <Plus className="h-4 w-4" /> Add list
        </Button>
      </div>

      {lists.length === 0 ? (
        <p className="text-center text-muted-foreground py-12">No lists yet. Create one above.</p>
      ) : (
        <div className="space-y-3">
          {lists.map((list) => <ListCard key={list.id} list={list} unitId={unitId} />)}
        </div>
      )}
    </div>
  );
}

function ListCard({ list, unitId }: { list: List; unitId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(true);
  const [newItem, setNewItem] = useState("");

  const { data: items = [] } = useQuery({
    queryKey: ["list-items", list.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("list_items").select("*").eq("list_id", list.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as Item[];
    },
  });

  const addItem = async () => {
    if (!newItem.trim()) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const content = newItem.trim();
    setNewItem("");
    const { error } = await supabase.from("list_items").insert({
      list_id: list.id, unit_id: unitId, content, created_by: u.user.id,
    });
    if (error) toast.error(error.message);
  };

  const toggle = async (item: Item) => {
    await supabase.from("list_items").update({ checked: !item.checked }).eq("id", item.id);
    qc.invalidateQueries({ queryKey: ["list-items", list.id] });
  };

  const remove = async (item: Item) => {
    const snapshot = item;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { error } = await supabase.from("list_items").delete().eq("id", item.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["list-items", list.id] });
    toast(`Deleted "${snapshot.content}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: iErr } = await supabase.from("list_items").insert({
            id: snapshot.id, list_id: snapshot.list_id, unit_id: unitId,
            content: snapshot.content, checked: snapshot.checked,
            created_by: u.user.id,
          });
          if (iErr) return toast.error(iErr.message);
          qc.invalidateQueries({ queryKey: ["list-items", list.id] });
        },
      },
    });
  };

  const deleteList = async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const uid = u.user.id;
    // Snapshot the list + items so Undo can restore both.
    const { data: snapItems } = await supabase
      .from("list_items").select("*").eq("list_id", list.id);
    const { error } = await supabase.from("lists").delete().eq("id", list.id);
    if (error) return toast.error(error.message);
    toast(`Deleted list "${list.title}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: lErr } = await supabase.from("lists").insert({
            id: list.id, unit_id: unitId, title: list.title, created_by: uid,
          });
          if (lErr) return toast.error(lErr.message);
          if (snapItems && snapItems.length > 0) {
            await supabase.from("list_items").insert(
              snapItems.map((i) => ({
                id: i.id, list_id: i.list_id, unit_id: i.unit_id,
                content: i.content, checked: i.checked, created_by: i.created_by ?? uid,
              })),
            );
          }
          qc.invalidateQueries({ queryKey: ["lists", unitId] });
          qc.invalidateQueries({ queryKey: ["list-items", list.id] });
        },
      },
    });
  };

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between p-4">
        <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 font-medium">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          {list.title}
          <span className="text-xs text-muted-foreground">
            ({items.filter((i) => !i.checked).length} open)
          </span>
        </button>
        <Button variant="ghost" size="icon" onClick={deleteList}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {open && (
        <div className="border-t border-border p-4 space-y-2">
          {items.map((item) => (
            <div key={item.id} className="flex items-center gap-3 group">
              <Checkbox checked={item.checked} onCheckedChange={() => toggle(item)} />
              <span className={`flex-1 text-sm ${item.checked ? "line-through text-muted-foreground" : ""}`}>
                {item.content}
              </span>
              <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100"
                onClick={() => remove(item)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          <div className="flex gap-2 pt-2">
            <Input
              placeholder="Add item…"
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addItem()}
            />
            <Button size="sm" onClick={addItem} disabled={!newItem.trim()}>Add</Button>
          </div>
        </div>
      )}
    </div>
  );
}
