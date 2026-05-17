import { useEffect, useState } from "react";
import { createFileRoute, Link, Outlet, useParams, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ArrowLeft, LogOut, UserPlus } from "lucide-react";
import { InviteMemberDialog } from "@/components/invite-member-dialog";

export const Route = createFileRoute("/_authenticated/app/u/$unitId")({
  component: UnitLayout,
});

const TABS = [
  { to: "/app/u/$unitId/lists", label: "Lists" },
  { to: "/app/u/$unitId/calendar", label: "Calendar" },
  { to: "/app/u/$unitId/reminders", label: "Tasks" },
  { to: "/app/u/$unitId/expenses", label: "Expenses" },
  { to: "/app/u/$unitId/members", label: "Members" },
] as const;

function UnitLayout() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId" });
  const location = useLocation();
  const navigate = useNavigate();

  const [me, setMe] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null));
  }, []);

  const { data: unit } = useQuery({
    queryKey: ["unit", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("units").select("id, name, default_currency").eq("id", unitId).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: myRole } = useQuery({
    queryKey: ["my-role", unitId, me],
    enabled: !!me,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unit_members").select("role")
        .eq("unit_id", unitId).eq("user_id", me!).maybeSingle();
      if (error) throw error;
      return data?.role ?? null;
    },
  });
  const isOwner = myRole === "owner";

  const logout = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/" });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link to="/app">
              <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
            </Link>
            <div className="text-lg font-semibold">{unit?.name ?? "…"}</div>
          </div>
          <div className="flex items-center gap-2">
            {isOwner && (
              <InviteMemberDialog
                unitId={unitId}
                inviterId={me}
                trigger={
                  <Button size="sm" variant="outline">
                    <UserPlus className="h-4 w-4" /> Invite
                  </Button>
                }
              />
            )}
            <Button variant="ghost" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4">
          {TABS.map((t) => {
            const active = location.pathname.startsWith(
              t.to.replace("$unitId", unitId),
            );
            return (
              <Link
                key={t.to}
                to={t.to}
                params={{ unitId }}
                className={`border-b-2 px-4 py-2 text-sm font-medium transition ${
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
