import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";

type Props = {
  unitId: string;
  inviterId: string | null;
  trigger: React.ReactNode;
};

export function InviteMemberDialog({ unitId, inviterId, trigger }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");

  const send = async () => {
    if (!email.trim() || !inviterId) return;
    const { error } = await supabase.from("unit_invites").insert({
      unit_id: unitId,
      email: email.trim().toLowerCase(),
      invited_by: inviterId,
    });
    if (error) return toast.error(error.message);
    toast.success(`Invited ${email}. They'll see the invite when they sign in.`);
    setEmail("");
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["invites", unitId] });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Invite by email</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Label>Email</Label>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
          />
          <p className="text-xs text-muted-foreground">
            They can accept this invite after they sign up or sign in with this email.
          </p>
        </div>
        <DialogFooter>
          <Button onClick={send} disabled={!email.trim()}>
            <UserPlus className="h-4 w-4" /> Send invite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
