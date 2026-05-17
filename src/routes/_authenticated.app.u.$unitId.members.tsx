import { useEffect, useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Mail, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { TOP_CURRENCIES, REST_CURRENCIES } from "@/lib/currencies";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/members")({
  component: MembersPage,
});

type Member = {
  user_id: string; role: "owner" | "member";
  profiles: { display_name: string | null; email: string } | null;
};
type Invite = { id: string; email: string; status: string; created_at: string };

function MembersPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/members" });
  const qc = useQueryClient();
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)); }, []);

  const { data: unit } = useQuery({
    queryKey: ["unit", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("units").select("id, name, default_currency").eq("id", unitId).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members-detail", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unit_members")
        .select("user_id, role, profiles(display_name, email)")
        .eq("unit_id", unitId);
      if (error) throw error;
      return data as unknown as Member[];
    },
  });

  const { data: invites = [] } = useQuery({
    queryKey: ["invites", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unit_invites")
        .select("id, email, status, created_at")
        .eq("unit_id", unitId)
        .eq("status", "pending");
      if (error) throw error;
      return data as unknown as Invite[];
    },
  });

  const myRole = members.find((m) => m.user_id === me)?.role;
  const isOwner = myRole === "owner";

  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");

  const invite = async () => {
    if (!email.trim() || !me) return;
    const { error } = await supabase.from("unit_invites").insert({
      unit_id: unitId, email: email.trim().toLowerCase(), invited_by: me,
    });
    if (error) return toast.error(error.message);
    toast.success(`Invited ${email}. They'll see the invite when they sign in.`);
    setEmail(""); setOpen(false);
    qc.invalidateQueries({ queryKey: ["invites", unitId] });
  };

  const revoke = async (id: string) => {
    await supabase.from("unit_invites").update({ status: "revoked" }).eq("id", id);
    qc.invalidateQueries({ queryKey: ["invites", unitId] });
  };

  const removeMember = async (m: Member) => {
    const { error } = await supabase
      .from("unit_members").delete()
      .eq("unit_id", unitId).eq("user_id", m.user_id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["members-detail", unitId] });
    const name = m.profiles?.display_name ?? m.profiles?.email ?? "member";
    toast(`Removed ${name}`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: iErr } = await supabase
            .from("unit_members")
            .insert({ unit_id: unitId, user_id: m.user_id, role: m.role });
          if (iErr) return toast.error(iErr.message);
          qc.invalidateQueries({ queryKey: ["members-detail", unitId] });
        },
      },
    });
  };

  const setDefaultCurrency = async (code: string) => {
    const { error } = await supabase.from("units").update({ default_currency: code }).eq("id", unitId);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["unit", unitId] });
    qc.invalidateQueries({ queryKey: ["unit-currency", unitId] });
    toast.success(`Default currency set to ${code}`);
  };

  return (
    <div className="space-y-8">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Unit settings</h2>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 flex items-center justify-between">
          <div>
            <div className="font-medium">Default currency</div>
            <div className="text-xs text-muted-foreground">Used as the default when adding expenses.</div>
          </div>
          <Select
            value={unit?.default_currency ?? "INR"}
            onValueChange={setDefaultCurrency}
            disabled={!isOwner}
          >
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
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
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">Members</h2>
          {isOwner && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild><Button size="sm"><UserPlus className="h-4 w-4" /> Invite</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Invite by email</DialogTitle></DialogHeader>
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  <p className="text-xs text-muted-foreground">
                    The person can accept this invite after they sign up or sign in with this email.
                  </p>
                </div>
                <DialogFooter><Button onClick={invite}>Send invite</Button></DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
        <div className="space-y-2">
          {members.map((m) => (
            <div key={m.user_id} className="flex items-center justify-between rounded-lg border border-border bg-card p-3">
              <div>
                <div className="font-medium">{m.profiles?.display_name ?? m.profiles?.email}</div>
                <div className="text-xs text-muted-foreground">{m.profiles?.email}</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={m.role === "owner" ? "default" : "secondary"}>{m.role}</Badge>
                {isOwner && m.user_id !== me && (
                  <Button size="icon" variant="ghost" onClick={() => removeMember(m)}>
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {invites.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">Pending invites</h2>
          <div className="space-y-2">
            {invites.map((i) => (
              <div key={i.id} className="flex items-center justify-between rounded-lg border border-border bg-card p-3">
                <div className="flex items-center gap-2 text-sm">
                  <Mail className="h-4 w-4 text-muted-foreground" /> {i.email}
                </div>
                {isOwner && (
                  <Button size="sm" variant="ghost" onClick={() => revoke(i.id)}>Revoke</Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
