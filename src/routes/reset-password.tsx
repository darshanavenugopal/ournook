import { useEffect, useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordField } from "@/components/password-field";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
});

type Status = "checking" | "ready" | "expired";

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>("checking");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setStatus("ready");
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setStatus("ready");
    });

    // If nothing arrived after 4s, assume the link is invalid/expired.
    const timer = setTimeout(() => {
      setStatus((s) => (s === "checking" ? "expired" : s));
    }, 4000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return toast.error("Password must be at least 8 characters.");
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success("Password updated. Signing you in…");
    navigate({ to: "/app" });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 block text-center text-lg font-semibold text-foreground">
          Our Nook
        </Link>
        {status === "checking" && (
          <p className="text-center text-sm text-muted-foreground">Verifying recovery link…</p>
        )}
        {status === "ready" && (
          <form onSubmit={submit} className="space-y-4">
            <h1 className="text-xl font-semibold">Set a new password</h1>
            <div className="space-y-1.5">
              <Label htmlFor="new-pwd">New password</Label>
              <PasswordField id="new-pwd" name="new-password" autoComplete="new-password"
                value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            </div>
            <Button type="submit" disabled={loading} className="w-full">
              {loading ? "Saving…" : "Update password"}
            </Button>
          </form>
        )}
        {status === "expired" && (
          <div className="space-y-4 text-center">
            <h1 className="text-xl font-semibold">Reset link expired</h1>
            <p className="text-sm text-muted-foreground">
              This password reset link is invalid or has expired. Request a new one from the sign-in page.
            </p>
            <Link to="/login">
              <Button className="w-full">Back to sign in</Button>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
