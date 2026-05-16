import { createFileRoute, Link, Outlet, useParams, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ArrowLeft, LogOut } from "lucide-react";

export const Route = createFileRoute("/_authenticated/app/f/$familyId")({
  component: FamilyLayout,
});

const TABS = [
  { to: "/app/f/$familyId/lists", label: "Lists" },
  { to: "/app/f/$familyId/expenses", label: "Expenses" },
  { to: "/app/f/$familyId/reminders", label: "Reminders" },
  { to: "/app/f/$familyId/members", label: "Members" },
] as const;

function FamilyLayout() {
  const { familyId } = useParams({ from: "/_authenticated/app/f/$familyId" });
  const location = useLocation();
  const navigate = useNavigate();

  const { data: family } = useQuery({
    queryKey: ["family", familyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("families").select("id, name").eq("id", familyId).single();
      if (error) throw error;
      return data;
    },
  });

  const logout = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/" });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <Link to="/app">
              <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
            </Link>
            <div className="text-lg font-semibold">{family?.name ?? "…"}</div>
          </div>
          <Button variant="ghost" size="sm" onClick={logout}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
        <nav className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4">
          {TABS.map((t) => {
            const active = location.pathname.startsWith(
              t.to.replace("$familyId", familyId),
            );
            return (
              <Link
                key={t.to}
                to={t.to}
                params={{ familyId }}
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
      <main className="mx-auto max-w-4xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
