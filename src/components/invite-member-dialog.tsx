import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Link2, Copy, Check, Share2 } from "lucide-react";
import { toast } from "sonner";

type Props = {
  unitId: string;
  inviterId: string | null;
  trigger: React.ReactNode;
};

function buildInviteUrl(token: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const params = new URLSearchParams({
    ref: token,
    utm_source: "invite",
    utm_medium: "referral",
    utm_campaign: "unit_invite",
  });
  return `${origin}/login?${params.toString()}`;
}

export function InviteMemberDialog({ unitId, inviterId, trigger }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const generate = async () => {
    if (!inviterId) return;
    setGenerating(true);
    const { data, error } = await supabase
      .from("unit_invites")
      .insert({ unit_id: unitId, email: null, invited_by: inviterId })
      .select("id")
      .single();
    setGenerating(false);
    if (error) return toast.error(error.message);
    setInviteToken(data.id);
    setInviteUrl(buildInviteUrl(data.id));
    qc.invalidateQueries({ queryKey: ["invites", unitId] });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Couldn't copy — long-press to select.");
    }
  };

  const share = async () => {
    if (!inviteUrl) return;
    if (navigator.share) {
      try { await navigator.share({ title: "Join my unit", url: inviteUrl }); } catch { /* dismissed */ }
    } else {
      copy(inviteUrl);
    }
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setInviteUrl(null);
      setInviteToken(null);
      setCopied(false);
    } else if (!inviteUrl) {
      // Auto-generate link on open
      void generate();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite by link</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Share this link. When they sign up (or sign in) they'll be added to this unit automatically.
          </p>

          <div className="space-y-1.5">
            <Label>Invite link</Label>
            <div className="flex gap-2">
              <Input readOnly value={inviteUrl ?? (generating ? "Generating…" : "")} />
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={!inviteUrl}
                onClick={() => inviteUrl && copy(inviteUrl)}
                aria-label="Copy link"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          {inviteToken && (
            <div className="space-y-1.5">
              <Label>Or share this invite code</Label>
              <div className="flex gap-2">
                <Input readOnly value={inviteToken} className="font-mono text-xs" />
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => copy(inviteToken)}
                  aria-label="Copy code"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                They can paste this on the home screen after signing up if they missed the link.
              </p>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={generate} disabled={generating}>
            <Link2 className="h-4 w-4" /> New link
          </Button>
          <Button type="button" onClick={share} disabled={!inviteUrl}>
            <Share2 className="h-4 w-4" /> Share
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
