import { useEffect, useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Mail, UserPlus, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/app/f/$familyId/members")({
  component: MembersPage,
});

type Member = {
  user_id: string; role: string;
  profiles: { display_name: string | null; email: string } | null;
};
type Invite = { id: string; email: string; status: string; created_at: string };

function MembersPage() {
  const { familyId } = useParams({ from: "/_authenticated/app/f/$familyId/members" });
  const qc = useQueryClient();
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)); }, []);

  const { data: members = [] } = useQuery({
    queryKey: ["members-detail", familyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("family_members")
        .select("user_id, role, profiles(display_name, email)")
        .eq("family_id", familyId);
      if (error) throw error;
      return data as unknown as Member[];
    },
  });

  const { data: invites = [] } = useQuery({
    queryKey: ["invites", familyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("family_invites")
        .select("id, email, status, created_at")
        .eq("family_id", familyId)
        .eq("status", "pending");
      if (error) throw error;
      return data as Invite[];
    },
  });

  const myRole = members.find((m) => m.user_id === me)?.role;
  const isOwner = myRole === "owner";

  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");

  const invite = async () => {
    if (!email.trim() || !me) return;
    const { error } = await supabase.from("family_invites").insert({
      family_id: familyId, email: email.trim().toLowerCase(), invited_by: me,
    });
    if (error) return toast.error(error.message);
    toast.success(`Invited ${email}. They'll see the invite when they sign in.`);
    setEmail(""); setOpen(false);
    qc.invalidateQueries({ queryKey: ["invites", familyId] });
  };

  const revoke = async (id: string) => {
    await supabase.from("family_invites").update({ status: "revoked" }).eq("id", id);
    qc.invalidateQueries({ queryKey: ["invites", familyId] });
  };

  const removeMember = async (userId: string) => {
    if (!confirm("Remove this member from the family?")) return;
    const { error } = await supabase
      .from("family_members").delete()
      .eq("family_id", familyId).eq("user_id", userId);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["members-detail", familyId] });
  };

  return (
    <div className="space-y-8">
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
                  <Button size="icon" variant="ghost" onClick={() => removeMember(m.user_id)}>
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
