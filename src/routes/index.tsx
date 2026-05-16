import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: "/app" });
  },
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="text-lg font-semibold text-foreground">Our Nook</div>
          <Link to="/login">
            <Button variant="ghost" size="sm">Sign in</Button>
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-24 text-center">
        <h1 className="text-5xl font-semibold tracking-tight text-foreground">
          One quiet place for your family.
        </h1>
        <p className="mt-6 text-lg text-muted-foreground">
          Shared lists that sync in real time. A fair expense ledger. Reminders
          everyone can see. Private to your family — never shared with anyone else.
        </p>
        <div className="mt-10 flex justify-center gap-3">
          <Link to="/login">
            <Button size="lg">Get started</Button>
          </Link>
        </div>
        <div className="mt-20 grid gap-6 text-left sm:grid-cols-3">
          <Feature title="Shared lists" body="Groceries, errands, weekend ideas — updates appear instantly for everyone." />
          <Feature title="Expense ledger" body="Log who paid what and how it splits. Always know who owes whom." />
          <Feature title="Reminders" body="Bills, birthdays, appointments — kept in one shared place." />
        </div>
      </main>
    </div>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="font-medium text-foreground">{title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
