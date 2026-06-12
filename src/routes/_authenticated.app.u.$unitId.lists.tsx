import { useEffect, useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Plus, Trash2, X, ChevronRight, ChevronDown, Pencil, ListChecks, Eye, ShoppingCart, List as ListIcon, CheckSquare, CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/lists")({
  component: ListsPage,
});

type List = { id: string; title: string; kind: string; created_at: string };
type Item = { id: string; list_id: string; content: string; checked: boolean; created_at: string; task_id: string | null };

const KIND_PRESETS = [
  { value: "todo", label: "To-do", icon: ListChecks },
  { value: "watchlist", label: "Watchlist", icon: Eye },
  { value: "shopping", label: "Shopping", icon: ShoppingCart },
] as const;

function kindIcon(kind: string) {
  const preset = KIND_PRESETS.find((k) => k.value === kind);
  return preset?.icon ?? ListIcon;
}

function ListsPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/lists" });
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<string>("todo");
  const [customKind, setCustomKind] = useState("");

  const { data: lists = [] } = useQuery({
    queryKey: ["lists", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lists").select("*").eq("unit_id", unitId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as List[];
    },
  });

  const { data: completedItems = [] } = useQuery({
    queryKey: ["completed-list-items", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("list_items")
        .select("id, list_id, content, checked, created_at, task_id, unit_id")
        .eq("unit_id", unitId)
        .eq("checked", true)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Item[];
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel(`unit-lists:${unitId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "list_items", filter: `unit_id=eq.${unitId}` },
        () => {
          qc.invalidateQueries({ queryKey: ["list-items"] });
          qc.invalidateQueries({ queryKey: ["completed-list-items", unitId] });
        })
      .on("postgres_changes", { event: "*", schema: "public", table: "lists", filter: `unit_id=eq.${unitId}` },
        () => qc.invalidateQueries({ queryKey: ["lists", unitId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [unitId, qc]);

  const [creating, setCreating] = useState(false);
  const createList = async () => {
    if (creating) return;
    if (!newTitle.trim()) return;
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const kind = newKind === "__custom" ? (customKind.trim() || "custom") : newKind;
    setCreating(true);
    try {
      const { error } = await supabase.from("lists").insert({
        unit_id: unitId, title: newTitle.trim(), kind, created_by: u.user.id,
      });
      if (error) return toast.error(error.message);
      setNewTitle(""); setNewKind("todo"); setCustomKind(""); setOpen(false);
      qc.invalidateQueries({ queryKey: ["lists", unitId] });
    } finally {
      setCreating(false);
    }
  };


  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4" /> New list</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create a list</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">List type</label>
                <Select value={newKind} onValueChange={setNewKind}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {KIND_PRESETS.map((k) => (
                      <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>
                    ))}
                    <SelectItem value="__custom">Custom…</SelectItem>
                  </SelectContent>
                </Select>
                {newKind === "__custom" && (
                  <Input
                    placeholder="Custom type (e.g. Bucket list)"
                    value={customKind}
                    onChange={(e) => setCustomKind(e.target.value)}
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Name</label>
                <Input
                  placeholder="e.g. Weekend chores"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && createList()}
                />
              </div>
            </div>
            <DialogFooter>
              <Button onClick={createList} disabled={!newTitle.trim() || creating}>{creating ? "Creating…" : "Create"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {lists.length === 0 ? (
        <p className="text-center text-muted-foreground py-12">No lists yet. Create one above.</p>
      ) : (
        <div className="space-y-3">
          {lists.map((list) => <ListCard key={list.id} list={list} unitId={unitId} />)}
        </div>
      )}

      {completedItems.length > 0 && (
        <CompletedSection lists={lists} items={completedItems} unitId={unitId} />
      )}
    </div>
  );
}

function ListCard({ list, unitId }: { list: List; unitId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(true);
  const [newItem, setNewItem] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState(list.title);
  const Icon = kindIcon(list.kind);

  const { data: items = [] } = useQuery({
    queryKey: ["list-items", list.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("list_items").select("*").eq("list_id", list.id)
        .is("deleted_at", null)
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
    const { error } = await supabase.rpc("soft_delete_list_item", { _id: item.id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["list-items", list.id] });
    toast(`Deleted "${item.content}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rErr } = await supabase.rpc("restore_list_item", { _id: item.id });
          if (rErr) return toast.error(rErr.message);
          qc.invalidateQueries({ queryKey: ["list-items", list.id] });
        },
      },
    });
  };

  const convertToTask = async (item: Item) => {
    const { data, error } = await supabase.rpc("convert_list_item_to_task", {
      _item_id: item.id, _due_at: null as unknown as string,
    });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["list-items", list.id] });
    qc.invalidateQueries({ queryKey: ["reminders", unitId] });
    toast.success("Added to Tasks", { description: `Task id: ${String(data).slice(0, 8)}…` });
  };

  const deleteList = async () => {
    const { error } = await supabase.rpc("soft_delete_list", { _id: list.id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["lists", unitId] });
    toast(`Deleted list "${list.title}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rErr } = await supabase.rpc("restore_list", { _id: list.id });
          if (rErr) return toast.error(rErr.message);
          qc.invalidateQueries({ queryKey: ["lists", unitId] });
        },
      },
    });
  };

  const saveRename = async () => {
    if (!titleDraft.trim() || titleDraft.trim() === list.title) { setRenaming(false); return; }
    const { error } = await supabase.rpc("rename_list", { _id: list.id, _title: titleDraft.trim() });
    if (error) return toast.error(error.message);
    setRenaming(false);
    qc.invalidateQueries({ queryKey: ["lists", unitId] });
  };

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between p-4">
        <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 font-medium flex-1 text-left">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <Icon className="h-4 w-4 text-muted-foreground" />
          {renaming ? (
            <Input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); saveRename(); }
                if (e.key === "Escape") { setTitleDraft(list.title); setRenaming(false); }
              }}
              onBlur={saveRename}
              className="h-7 max-w-[18rem]"
            />
          ) : (
            <>
              <span>{list.title}</span>
              <span className="text-xs text-muted-foreground capitalize">· {list.kind}</span>
              <span className="text-xs text-muted-foreground">
                ({items.filter((i) => !i.checked).length} open)
              </span>
            </>
          )}
        </button>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); setTitleDraft(list.title); setRenaming(true); }}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={deleteList}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {open && (
        <div className="border-t border-border p-4 space-y-2">
          {items.filter((i) => !i.checked).map((item) => (
            <ListItemRow
              key={item.id}
              item={item}
              listId={list.id}
              listKind={list.kind}
              onToggle={toggle}
              onRemove={remove}
              onConvertToTask={convertToTask}
            />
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

function ListItemRow({
  item, listId, listKind, onToggle, onRemove, onConvertToTask,
}: {
  item: Item;
  listId: string;
  listKind: string;
  onToggle: (item: Item) => void;
  onRemove: (item: Item) => void;
  onConvertToTask: (item: Item) => void;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.content);

  const startEdit = () => {
    setDraft(item.content);
    setEditing(true);
  };

  const saveEdit = async () => {
    const next = draft.trim();
    if (!next || next === item.content) {
      setEditing(false);
      setDraft(item.content);
      return;
    }
    const { error } = await supabase.from("list_items").update({ content: next }).eq("id", item.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setEditing(false);
    qc.invalidateQueries({ queryKey: ["list-items", listId] });
  };

  return (
    <div className="flex items-center gap-3 group">
      <Checkbox checked={item.checked} onCheckedChange={() => onToggle(item)} />
      {editing ? (
        <Input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); saveEdit(); }
            if (e.key === "Escape") { setDraft(item.content); setEditing(false); }
          }}
          onBlur={saveEdit}
          className="h-7 flex-1"
        />
      ) : (
        <button
          type="button"
          onClick={startEdit}
          className="flex-1 text-left text-sm hover:text-foreground/80 transition-colors"
        >
          {item.content}
        </button>
      )}
      {listKind === "todo" && !item.task_id && !editing && (
        <Button
          variant="ghost" size="sm"
          className="opacity-0 group-hover:opacity-100 h-7"
          onClick={() => onConvertToTask(item)}
          title="Convert to task"
        >
          <CheckSquare className="h-3.5 w-3.5" /> Task
        </Button>
      )}
      {item.task_id && (
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Task</span>
      )}
      <Button variant="ghost" size="icon"
        className="text-muted-foreground hover:text-foreground"
        onClick={() => onRemove(item)}>
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}

function CompletedSection({
  lists, items, unitId,
}: { lists: List[]; items: Item[]; unitId: string }) {
  const qc = useQueryClient();

  const uncheck = async (item: Item) => {
    const { error } = await supabase.from("list_items").update({ checked: false }).eq("id", item.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["list-items", item.list_id] });
    qc.invalidateQueries({ queryKey: ["completed-list-items", unitId] });
  };

  const remove = async (item: Item) => {
    const { error } = await supabase.rpc("soft_delete_list_item", { _id: item.id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["list-items", item.list_id] });
    qc.invalidateQueries({ queryKey: ["completed-list-items", unitId] });
    toast(`Deleted "${item.content}"`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: rErr } = await supabase.rpc("restore_list_item", { _id: item.id });
          if (rErr) return toast.error(rErr.message);
          qc.invalidateQueries({ queryKey: ["list-items", item.list_id] });
          qc.invalidateQueries({ queryKey: ["completed-list-items", unitId] });
        },
      },
    });
  };

  const grouped = lists
    .map((l) => ({ list: l, entries: items.filter((i) => i.list_id === l.id) }))
    .filter((g) => g.entries.length > 0);

  return (
    <Collapsible defaultOpen={false} className="rounded-lg border border-border bg-card">
      <CollapsibleTrigger className="flex w-full items-center gap-2 p-4 font-medium text-left">
        
        <ChevronRight className="h-4 w-4 transition-transform data-[state=open]:rotate-90" />
        <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
        <span>Completed</span>
        <span className="text-xs text-muted-foreground">({items.length})</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="border-t border-border p-4 space-y-4">
          {grouped.map(({ list, entries }) => (
            <CompletedListGroup
              key={list.id}
              list={list}
              entries={entries}
              onUncheck={uncheck}
              onRemove={remove}
            />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function CompletedListGroup({
  list, entries, onUncheck, onRemove,
}: {
  list: List;
  entries: Item[];
  onUncheck: (item: Item) => void;
  onRemove: (item: Item) => void;
}) {
  const [open, setOpen] = useState(false);
  const Icon = kindIcon(list.kind);
  return (
    <div className="space-y-2">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 text-sm font-medium w-full text-left"
      >
        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        <Icon className="h-4 w-4 text-muted-foreground" />
        <span>{list.title}</span>
        <span className="text-xs text-muted-foreground capitalize">· {list.kind}</span>
        <span className="text-xs text-muted-foreground">({entries.length})</span>
      </button>
      {open && (
        <div className="space-y-2 pl-6">
          {entries.map((item) => (
            <div key={item.id} className="flex items-center gap-3 group">
              <Checkbox checked onCheckedChange={() => onUncheck(item)} />
              <span className="flex-1 text-sm line-through text-muted-foreground">
                {item.content}
              </span>
              {item.task_id && (
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Task</span>
              )}
              <Button
                variant="ghost" size="icon"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => onRemove(item)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

