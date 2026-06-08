import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSessionUser } from "@/hooks/use-session-user";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plus, Users, LogOut, Mail, UserPlus, ArrowRight, Settings, Ticket, UserCog } from "lucide-react";
import { TOP_CURRENCIES, REST_CURRENCIES } from "@/lib/currencies";
import { clearPendingInvite, readPendingInvite, redeemInvite } from "@/lib/invite";
import { useProfile } from "@/hooks/use-session-user";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/app/")({
  component: UnitPicker,
});

type Unit = { id: string; name: string; created_at: string; default_currency?: string };
type Invite = { id: string; unit_id: string; email: string; unit_name: string };

function UnitPicker() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useSessionUser();
  const { displayName } = useProfile();

  const { data: units = [], isLoading } = useQuery({
    queryKey: ["my-units"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unit_members")
        .select("unit:units(id, name, created_at)")
        .order("joined_at", { ascending: true });
      if (error) throw error;
      const mapped = (data ?? [])
        .map((r: { unit: Unit | Unit[] | null }) =>
          Array.isArray(r.unit) ? r.unit[0] : r.unit,
        )
        .filter(Boolean) as Unit[];
      const seen = new Set<string>();
      return mapped.filter((u) => (seen.has(u.id) ? false : (seen.add(u.id), true)));
    },
  });

  const { data: invites = [] } = useQuery({
    queryKey: ["my-invites", user?.email, units.map((u) => u.id).join(",")],
    enabled: !!user?.email,
    queryFn: async () => {
      const [inv, names] = await Promise.all([
        supabase
          .from("unit_invites")
          .select("id, unit_id, email, created_at")
          .eq("status", "pending")
          .ilike("email", user!.email)
          .order("created_at", { ascending: false }),
        supabase.rpc("invite_unit_names"),
      ]);
      if (inv.error) throw inv.error;
      if (names.error) throw names.error;
      const joinedUnitIds = new Set(units.map((u) => u.id));
      const nameById = new Map<string, string>(
        (names.data ?? []).map((r: { invite_id: string; unit_name: string }) => [r.invite_id, r.unit_name]),
      );
      const seenUnits = new Set<string>();
      return (inv.data ?? [])
        .filter((i) => !joinedUnitIds.has(i.unit_id))
        .filter((i) => (seenUnits.has(i.unit_id) ? false : (seenUnits.add(i.unit_id), true)))
        .map((i) => ({
          id: i.id, unit_id: i.unit_id, email: i.email,
          unit_name: nameById.get(i.id) ?? "a nook",
        })) as Invite[];
    },
  });

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCurrency, setNewCurrency] = useState("INR");
  const [createOpen, setCreateOpen] = useState(false);

  // Post-create invite modal state.
  const [postInviteOpen, setPostInviteOpen] = useState(false);
  const [createdUnit, setCreatedUnit] = useState<Unit | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");

  const createUnit = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    const { data, error } = await supabase.rpc("create_unit", { _name: newName.trim() });
    if (error) { setCreating(false); return toast.error(error.message); }
    const unit = data as Unit;

    // Persist the default currency choice.
    if (newCurrency !== "INR") {
      await supabase.from("units").update({ default_currency: newCurrency }).eq("id", unit.id);
    }

    setCreating(false);
    setNewName(""); setNewCurrency("INR"); setCreateOpen(false);
    qc.invalidateQueries({ queryKey: ["my-units"] });

    // Open the invite step.
    setCreatedUnit(unit);
    setPostInviteOpen(true);
  };

  const [sendingInvite, setSendingInvite] = useState(false);
  const sendPostCreateInvite = async () => {
    if (sendingInvite) return;
    if (!createdUnit || !user) return;
    if (!inviteEmail.trim()) return;
    setSendingInvite(true);
    try {
      const { error } = await supabase.from("unit_invites").insert({
        unit_id: createdUnit.id,
        email: inviteEmail.trim().toLowerCase(),
        invited_by: user.id,
      });
      if (error) return toast.error(error.message);
      toast.success(`Invited ${inviteEmail}.`);
      setInviteEmail("");
      setPostInviteOpen(false);
      navigate({ to: "/app/u/$unitId", params: { unitId: createdUnit.id } });
    } finally {
      setSendingInvite(false);
    }
  };


  const skipInvite = () => {
    if (!createdUnit) return;
    setPostInviteOpen(false);
    navigate({ to: "/app/u/$unitId", params: { unitId: createdUnit.id } });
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

  // Auto-redeem any pending invite token captured pre-signup.
  useEffect(() => {
    if (!user) return;
    const token = readPendingInvite();
    if (!token) return;
    (async () => {
      const unitId = await redeemInvite(token);
      clearPendingInvite();
      if (unitId) {
        qc.invalidateQueries();
        toast.success("Joined nook via invite link");
        navigate({ to: "/app/u/$unitId", params: { unitId } });
      }
    })();
  }, [user, qc, navigate]);

  // Manual code entry
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const submitCode = async () => {
    const token = code.trim();
    if (!token) return;
    setRedeeming(true);
    const unitId = await redeemInvite(token);
    setRedeeming(false);
    if (!unitId) return toast.error("That invite code isn't valid or has been used.");
    setCode(""); setCodeOpen(false);
    qc.invalidateQueries();
    toast.success("Joined nook");
    navigate({ to: "/app/u/$unitId", params: { unitId } });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-4">
          <div className="text-lg font-semibold">Our Nook</div>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <Link
              to="/app/account"
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-accent hover:text-accent-foreground"
              aria-label="Account settings"
            >
              <UserCog className="h-4 w-4" />
              <span className="hidden sm:inline max-w-[160px] truncate">{displayName || user?.email}</span>
            </Link>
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

        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">{units.length === 1 ? "Nook" : "Nooks"}</h2>
          <div className="flex items-center gap-2">
            <Dialog open={codeOpen} onOpenChange={setCodeOpen}>
              <DialogTrigger asChild>
                <Button size="sm" variant="outline"><Ticket className="h-4 w-4" /> Have a code?</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Enter invite code</DialogTitle></DialogHeader>
                <div className="space-y-2">
                  <Label>Invite code</Label>
                  <Input
                    placeholder="Paste the code from your invite"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submitCode()}
                    className="font-mono"
                  />
                  <p className="text-xs text-muted-foreground">
                    Ask the person who invited you to share the link or the code shown in their invite dialog.
                  </p>
                </div>
                <DialogFooter>
                  <Button onClick={submitCode} disabled={redeeming || !code.trim()}>
                    {redeeming ? "Joining…" : "Join nook"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger asChild>
                <Button size="sm"><Plus className="h-4 w-4" /> New nook</Button>
              </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Create a new nook</DialogTitle></DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Nook name</Label>
                  <Input
                    placeholder="e.g. The Sharmas, Apt 4B, Roomies"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && createUnit()}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Default currency</Label>
                  <Select value={newCurrency} onValueChange={setNewCurrency}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TOP_CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>{c.code} — {c.name}</SelectItem>
                      ))}
                      <SelectSeparator />
                      {REST_CURRENCIES.map((c) => (
                        <SelectItem key={c.code} value={c.code}>{c.code} — {c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button onClick={createUnit} disabled={creating || !newName.trim()}>
                  Create nook
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          </div>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : units.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-12 text-center">
            <Users className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-muted-foreground">No nooks yet. Create one to get started.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {units.map((u) => (
              <div
                key={u.id}
                className="relative rounded-lg border border-border bg-card transition hover:border-primary/50"
              >
                <Link
                  to="/app/u/$unitId"
                  params={{ unitId: u.id }}
                  className="block p-5 pr-12"
                >
                  <h3 className="font-medium">{u.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Since {new Date(u.created_at).toLocaleDateString()}
                  </p>
                </Link>
                <Link
                  to="/app/u/$unitId/settings"
                  params={{ unitId: u.id }}
                  aria-label={`${u.name} settings`}
                  className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                >
                  <Settings className="h-4 w-4" />
                </Link>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Post-create invite step */}
      <Dialog open={postInviteOpen} onOpenChange={(o) => { if (!o) skipInvite(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite your partner to {createdUnit?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Email</Label>
            <Input
              type="email"
              placeholder="partner@example.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && sendPostCreateInvite()}
            />
            <p className="text-xs text-muted-foreground">
              They'll see the invite the next time they sign in with this email. You can also invite later from the Members tab.
            </p>
          </div>
          <DialogFooter className="flex justify-between sm:justify-between">
            <Button variant="ghost" onClick={skipInvite}>
              Skip for now <ArrowRight className="h-4 w-4" />
            </Button>
            <Button onClick={sendPostCreateInvite} disabled={!inviteEmail.trim() || sendingInvite}>
              <UserPlus className="h-4 w-4" /> {sendingInvite ? "Sending…" : "Send invite"}
            </Button>

          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
