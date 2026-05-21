import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-session-user";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordField } from "@/components/password-field";
import { ArrowLeft, Check, Pencil, X } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/app/account")({
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, profile, displayName, isLoading } = useProfile();

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    if (profile) setNameDraft(profile.display_name ?? "");
  }, [profile]);

  const saveName = async () => {
    if (!user) return;
    const next = nameDraft.trim();
    if (!next) return toast.error("Name can't be empty.");
    setSavingName(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: next })
      .eq("id", user.id);
    setSavingName(false);
    if (error) return toast.error(error.message);
    toast.success("Name updated.");
    setEditingName(false);
    qc.invalidateQueries({ queryKey: ["profile", user.id] });
  };

  // Password change
  const [changingPwd, setChangingPwd] = useState(false);
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 8) return toast.error("Password must be at least 8 characters.");
    if (newPwd !== confirmPwd) return toast.error("Passwords don't match.");
    setSavingPwd(true);
    const { error } = await supabase.auth.updateUser({ password: newPwd });
    setSavingPwd(false);
    if (error) return toast.error(error.message);
    toast.success("Password updated.");
    setNewPwd(""); setConfirmPwd(""); setChangingPwd(false);
  };

  const cancelPwd = () => {
    setNewPwd(""); setConfirmPwd(""); setChangingPwd(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-6 py-4">
          <Link to="/app">
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <div>
            <div className="text-lg font-semibold">Account settings</div>
            <div className="text-xs text-muted-foreground">Manage your profile and password</div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-6 py-8">
        {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}

        {/* Name */}
        <section className="rounded-lg border border-border bg-card p-5">
          <div className="mb-2 flex items-center justify-between">
            <Label htmlFor="acct-name">Name</Label>
            {!editingName && (
              <Button
                variant="ghost" size="sm"
                onClick={() => { setNameDraft(profile?.display_name ?? ""); setEditingName(true); }}
              >
                <Pencil className="h-4 w-4" /> Edit
              </Button>
            )}
          </div>
          {editingName ? (
            <div className="flex items-center gap-2">
              <Input
                id="acct-name"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                autoFocus
                maxLength={100}
              />
              <Button size="sm" onClick={saveName} disabled={savingName}>
                <Check className="h-4 w-4" /> Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditingName(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="text-sm">{displayName || <span className="text-muted-foreground">No name set</span>}</div>
          )}
        </section>

        {/* Email (read-only) */}
        <section className="rounded-lg border border-border bg-card p-5">
          <Label className="mb-2 block">Email</Label>
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm">{user?.email}</div>
            <span className="text-xs text-muted-foreground">Can't be changed</span>
          </div>
        </section>

        {/* Password */}
        <section className="rounded-lg border border-border bg-card p-5">
          <div className="mb-2 flex items-center justify-between">
            <Label>Password</Label>
            {!changingPwd && (
              <Button variant="ghost" size="sm" onClick={() => setChangingPwd(true)}>
                <Pencil className="h-4 w-4" /> Change
              </Button>
            )}
          </div>
          {!changingPwd ? (
            <div className="text-sm tracking-widest text-muted-foreground">••••••••••</div>
          ) : (
            <form onSubmit={savePassword} className="space-y-3">
              <p className="text-xs text-muted-foreground">
                For your security, your current password can't be displayed. Enter a new one below — use the eye icon to verify what you typed.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="new-pwd">New password</Label>
                <PasswordField
                  id="new-pwd" name="new-password" autoComplete="new-password"
                  value={newPwd} onChange={(e) => setNewPwd(e.target.value)}
                  required minLength={8}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-pwd">Confirm new password</Label>
                <PasswordField
                  id="confirm-pwd" name="new-password" autoComplete="new-password"
                  value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)}
                  required minLength={8}
                />
              </div>
              <div className="flex items-center gap-2">
                <Button type="submit" size="sm" disabled={savingPwd}>
                  {savingPwd ? "Saving…" : "Update password"}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={cancelPwd}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </section>

        <div className="pt-2">
          <Button
            variant="ghost" size="sm"
            onClick={async () => { await supabase.auth.signOut(); navigate({ to: "/" }); }}
          >
            Sign out
          </Button>
        </div>
      </main>
    </div>
  );
}
