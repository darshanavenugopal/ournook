import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSessionUser } from "@/hooks/use-session-user";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Users, LogOut, Mail } from "lucide-react";

export const Route = createFileRoute("/_authenticated/app/")({
  component: UnitPicker,
});

type Unit = { id: string; name: string; created_at: string };
type Invite = { id: string; unit_id: string; email: string; unit_name: string };

function UnitPicker() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useSessionUser();

  const { data: units = [], isLoading } = useQuery({
    queryKey: ["my-units"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unit_members")
        .select("unit:units(id, name, created_at)")
        .order("joined_at", { ascending: true });
      if (error) throw error;
      return (data ?? [])
        .map((r: { unit: Unit | Unit[] | null }) =>
          Array.isArray(r.unit) ? r.unit[0] : r.unit,
        )
        .filter(Boolean) as Unit[];
    },
  });

  const { data: invites = [] } = useQuery({
    queryKey: ["my-invites", user?.email],
    enabled: !!user,
    queryFn: async () => {
      // Two parallel reads: invite rows (RLS-allowed for the invitee)
      // and unit names via SECURITY DEFINER RPC (units RLS blocks non-members).
      const [inv, names] = await Promise.all([
        supabase
          .from("unit_invites")
          .select("id, unit_id, email")
          .eq("status", "pending"),
        supabase.rpc("invite_unit_names"),
      ]);
      if (inv.error) throw inv.error;
      if (names.error) throw names.error;
      const nameById = new Map<string, string>(
        (names.data ?? []).map((r: { invite_id: string; unit_name: string }) => [r.invite_id, r.unit_name]),
      );
      return (inv.data ?? []).map((i) => ({
        id: i.id, unit_id: i.unit_id, email: i.email,
        unit_name: nameById.get(i.id) ?? "a unit",
      })) as Invite[];
    },
  });

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const createUnit = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    const { data, error } = await supabase.rpc("create_unit", { _name: newName.trim() });
    setCreating(false);
    if (error) return toast.error(error.message);
    const unit = data as Unit;
    setNewName("");
    qc.invalidateQueries({ queryKey: ["my-units"] });
    navigate({ to: "/app/u/$unitId", params: { unitId: unit.id } });
  };

  const acceptInvite = async (inv: Invite) => {
    const { error } = await supabase.rpc("accept_invite", { _invite_id: inv.id });
    if (error) return toast.error(error.message);
    qc.invalidateQueries();
    toast.success(`Joined ${inv.unit_name}`);
  };

  const logout = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/" });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <div className="text-lg font-semibold">Our Nook</div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="hidden sm:inline">{user?.email}</span>
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10">
        {invites.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-3 text-sm font-medium text-muted-foreground">Pending invitations</h2>
            <div className="space-y-2">
              {invites.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between rounded-lg border border-border bg-card p-4">
                  <div className="flex items-center gap-3">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <span>You're invited to <strong>{inv.unit_name}</strong></span>
                  </div>
                  <Button size="sm" onClick={() => acceptInvite(inv)}>Accept</Button>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold">Your units</h2>
          <Dialog>
            <DialogTrigger asChild>
              <Button size="sm"><Plus className="h-4 w-4" /> New unit</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create a new unit</DialogTitle></DialogHeader>
              <Input
                placeholder="e.g. The Sharmas, Apt 4B, Roomies"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createUnit()}
              />
              <DialogFooter>
                <Button onClick={createUnit} disabled={creating || !newName.trim()}>
                  Create
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : units.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-12 text-center">
            <Users className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-muted-foreground">No units yet. Create one to get started.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {units.map((u) => (
              <Link
                key={u.id}
                to="/app/u/$unitId"
                params={{ unitId: u.id }}
                className="rounded-lg border border-border bg-card p-5 transition hover:border-primary/50"
              >
                <h3 className="font-medium">{u.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Since {new Date(u.created_at).toLocaleDateString()}
                </p>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
