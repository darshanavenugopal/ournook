import { useEffect, useState } from "react";
import { createFileRoute, redirect, useNavigate, useSearch, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { PENDING_INVITE_KEY, stashPendingInvite } from "@/lib/invite";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PasswordField } from "@/components/password-field";
import { toast } from "sonner";

type LoginSearch = { redirect?: string; ref?: string };

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
    ref: typeof search.ref === "string" ? search.ref : undefined,
  }),
  beforeLoad: async ({ search }) => {
    // If a ref came in via the URL, stash it for post-signup redemption.
    const s = search as LoginSearch;
    if (s.ref && typeof window !== "undefined") {
      try { localStorage.setItem("pending_invite_ref", s.ref); } catch { /* ignore */ }
    }
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      throw redirect({ to: s.redirect ?? "/app" });
    }
  },
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const search = useSearch({ from: "/login" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  // Belt-and-braces: persist ref if user arrived via /login?ref=...
  useEffect(() => {
    if (search.ref) stashPendingInvite(search.ref);
  }, [search.ref]);

  const redirectTarget = search.redirect ?? "/app";
  const hasInvite = !!search.ref || (typeof window !== "undefined" && !!localStorage.getItem(PENDING_INVITE_KEY));

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) return toast.error(error.message);
    navigate({ to: redirectTarget });
  };

  const signUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Land on "/" so the URL hash is consumed before the auth-gated route loads.
        emailRedirectTo: `${window.location.origin}/`,
        data: { display_name: displayName || email.split("@")[0] },
      },
    });
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success("Check your email to confirm your account, then sign in.");
  };

  const sendReset = async () => {
    if (!email) return toast.error("Enter your email above first.");
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) return toast.error(error.message);
    setForgotOpen(false);
    toast.success("Check your email for a reset link.");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 block text-center text-lg font-semibold text-foreground">
          Our Nook
        </Link>
        {hasInvite && (
          <div className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
            You've been invited to join a unit. Sign in or create an account to accept.
          </div>
        )}
        <Tabs defaultValue="signin">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signin">Sign in</TabsTrigger>
            <TabsTrigger value="signup">Create account</TabsTrigger>
          </TabsList>
          <TabsContent value="signin">
            <form onSubmit={signIn} className="mt-6 space-y-4">
              <Field id="si-email" label="Email" type="email" name="email" autoComplete="email" value={email} onChange={setEmail} />
              <PwdField id="si-pwd" label="Password" name="password" autoComplete="current-password" value={password} onChange={setPassword} />
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? "Signing in…" : "Sign in"}
              </Button>
              <div className="text-center">
                {forgotOpen ? (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      We'll send a reset link to the email above.
                    </p>
                    <div className="flex justify-center gap-2">
                      <Button type="button" size="sm" variant="ghost"
                        onClick={() => setForgotOpen(false)}>Cancel</Button>
                      <Button type="button" size="sm" onClick={sendReset}>
                        Send reset link
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button type="button"
                    onClick={() => setForgotOpen(true)}
                    className="text-xs text-muted-foreground underline-offset-4 hover:underline">
                    Forgot password?
                  </button>
                )}
              </div>
            </form>
          </TabsContent>
          <TabsContent value="signup">
            <form onSubmit={signUp} className="mt-6 space-y-4">
              <Field id="su-name" label="Your name" name="name" autoComplete="name" value={displayName} onChange={setDisplayName} />
              <Field id="su-email" label="Email" type="email" name="email" autoComplete="email" value={email} onChange={setEmail} />
              <PwdField id="su-pwd" label="Password" name="new-password" autoComplete="new-password" value={password} onChange={setPassword} />
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? "Creating…" : "Create account"}
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function Field({
  id, label, type = "text", name, autoComplete, value, onChange,
}: { id: string; label: string; type?: string; name?: string; autoComplete?: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} name={name} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} required />
    </div>
  );
}

function PwdField({
  id, label, name, autoComplete, value, onChange,
}: { id: string; label: string; name?: string; autoComplete?: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <PasswordField id={id} name={name} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} required />
    </div>
  );
}

function Field({
  id, label, type = "text", value, onChange,
}: { id: string; label: string; type?: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} required />
    </div>
  );
}
