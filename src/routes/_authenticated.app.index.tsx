import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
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
type Invite = { id: string; unit_id: string; email: string; units: { name: string } | null };

function useUser() {
  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setUser({ id: data.user.id, email: data.user.email ?? "" });
    });
  }, []);
  return user;
}

function UnitPicker() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useUser();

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
      const { data, error } = await supabase
        .from("unit_invites")
        .select("id, unit_id, email, units(name)")
        .eq("status", "pending");
      if (error) throw error;
      return data as unknown as Invite[];
    },
  });

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const createUnit = async () => {
    if (!newName.trim()) return;
    setCreating(true);

    // Always read the freshest auth state right before the insert so
    // created_by matches auth.uid() on the server (RLS WITH CHECK).
    const { data: sessionData, error: sessErr } = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (sessErr || !session?.user) {
      setCreating(false);
      toast.error("Your session expired. Please sign in again.");
      navigate({ to: "/login" });
      return;
    }
    const uid = session.user.id;

    const { data: unit, error } = await supabase
      .from("units")
      .insert({ name: newName.trim(), created_by: uid })
      .select()
      .single();
    if (error) {
      setCreating(false);
      return toast.error(error.message);
    }
    const { error: mErr } = await supabase
      .from("unit_members")
      .insert({ unit_id: unit.id, user_id: uid, role: "owner" });
    setCreating(false);
    if (mErr) return toast.error(mErr.message);
    setNewName("");
    qc.invalidateQueries({ queryKey: ["my-units"] });
    navigate({ to: "/app/u/$unitId", params: { unitId: unit.id } });
  };

  const acceptInvite = async (inv: Invite) => {
    if (!user) return;
    const { error } = await supabase
      .from("unit_members")
      .insert({ unit_id: inv.unit_id, user_id: user.id, role: "member" });
    if (error) return toast.error(error.message);
    await supabase.from("unit_invites").update({ status: "accepted" }).eq("id", inv.id);
    qc.invalidateQueries();
    toast.success(`Joined ${inv.units?.name ?? "unit"}`);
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
                    <span>You're invited to <strong>{inv.units?.name ?? "a unit"}</strong></span>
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
