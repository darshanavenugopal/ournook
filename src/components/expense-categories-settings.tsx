import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Check, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useExpenseCategories, validateCategoryName, type ExpenseCategory } from "@/lib/expense-categories";

type Confirm =
  | { kind: "delete"; cat: ExpenseCategory; count: number }
  | { kind: "merge"; cat: ExpenseCategory; target: string };

export function ExpenseCategoriesSettings({ unitId, isOwner }: { unitId: string; isOwner: boolean }) {
  const qc = useQueryClient();
  const { data: cats = [] } = useExpenseCategories(unitId);
  const names = cats.map((c) => c.name);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["expense-categories", unitId] });
    qc.invalidateQueries({ queryKey: ["expenses", unitId] });
  };

  const add = async () => {
    const err = validateCategoryName(newName, names);
    if (err) return toast.error(err);
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("add_expense_category", { _unit_id: unitId, _name: newName.trim() });
    setBusy(false);
    if (error) return toast.error(error.message);
    setNewName("");
    refresh();
  };

  const rename = async (cat: ExpenseCategory, merge = false) => {
    const n = editName.trim();
    if (n === cat.name) return setEditing(null);
    const target = names.find((x) => x.toLowerCase() === n.toLowerCase() && x !== cat.name);
    if (target && !merge && target.toLowerCase() !== cat.name.toLowerCase()) {
      return setConfirm({ kind: "merge", cat, target });
    }
    if (!n) return toast.error("Category name is required");
    if (n.toLowerCase() === "unassigned") return toast.error('"Unassigned" is reserved');
    setBusy(true);
    const { error } = await supabase.rpc("rename_expense_category", { _id: cat.id, _name: n, _merge: merge });
    setBusy(false);
    if (error) return toast.error(error.message);
    setEditing(null);
    refresh();
    toast.success(merge ? `Merged into ${target}` : `Renamed to ${n}`);
  };

  const askDelete = async (cat: ExpenseCategory) => {
    const { count, error } = await supabase
      .from("expenses").select("id", { count: "exact", head: true })
      .eq("unit_id", unitId).ilike("category", cat.name);
    if (error) return toast.error(error.message);
    if (!count) return doDelete(cat);
    setConfirm({ kind: "delete", cat, count });
  };

  const doDelete = async (cat: ExpenseCategory) => {
    const { data: ids, error } = await supabase.rpc("delete_expense_category", { _id: cat.id });
    if (error) return toast.error(error.message);
    refresh();
    toast(`Deleted ${cat.name}`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: uErr } = await supabase.rpc("restore_expense_category", {
            _unit_id: unitId, _name: cat.name, _expense_ids: (ids as string[]) ?? [],
          });
          if (uErr) return toast.error(uErr.message);
          refresh();
        },
      },
    });
  };

  return (
    <section>
      <h2 className="mb-3 text-sm font-medium text-muted-foreground">Expense categories</h2>
      <div className="rounded-lg border border-border bg-card divide-y divide-border">
        {cats.map((c) => (
          <div key={c.id} className="flex items-center gap-2 p-3">
            {editing === c.id ? (
              <>
                <Input autoFocus value={editName} onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") void rename(c); if (e.key === "Escape") setEditing(null); }}
                  className="h-8" />
                <Button size="icon" variant="ghost" disabled={busy} onClick={() => void rename(c)} aria-label="Save">
                  <Check className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => setEditing(null)} aria-label="Cancel">
                  <X className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <>
                <span className="flex-1 text-sm">{c.name}</span>
                {isOwner && (
                  <>
                    <Button size="icon" variant="ghost" aria-label={`Rename ${c.name}`}
                      onClick={() => { setEditing(c.id); setEditName(c.name); }}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`}
                      className="text-muted-foreground hover:text-foreground" onClick={() => void askDelete(c)}>
                      <X className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        ))}
        {cats.length === 0 && <div className="p-3 text-sm text-muted-foreground">No categories yet.</div>}
        {isOwner && (
          <div className="flex items-center gap-2 p-3">
            <Input placeholder="New category" value={newName} onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void add(); }} className="h-8" />
            <Button size="sm" disabled={busy || !newName.trim()} onClick={() => void add()}>
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
        )}
      </div>
      {!isOwner && <p className="mt-2 text-xs text-muted-foreground">Only the Nook owner can change categories.</p>}

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "delete" ? `Delete ${confirm.cat.name}?` : `Merge into ${confirm?.kind === "merge" ? confirm.target : ""}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "delete"
                ? `${confirm.count} expense${confirm.count === 1 ? " uses" : "s use"} this category. They'll move to Unassigned.`
                : confirm?.kind === "merge"
                  ? `"${confirm.target}" already exists. All "${confirm.cat.name}" expenses will move to "${confirm.target}".`
                  : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              const c = confirm; setConfirm(null);
              if (c?.kind === "delete") void doDelete(c.cat);
              if (c?.kind === "merge") void rename(c.cat, true);
            }}>
              {confirm?.kind === "delete" ? "Delete" : "Merge"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
