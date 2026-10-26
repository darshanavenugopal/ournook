import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Mail, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { TOP_CURRENCIES, REST_CURRENCIES } from "@/lib/currencies";
import { InviteMemberDialog } from "@/components/invite-member-dialog";
import { ExpenseCategoriesSettings } from "@/components/expense-categories-settings";

export const Route = createFileRoute("/_authenticated/app/u/$unitId/settings")({
  component: UnitSettingsPage,
});

type Profile = { id: string; display_name: string | null; email: string };
type MemberRow = { user_id: string; role: "owner" | "member" };
type Member = MemberRow & { profile: Profile | null };
type Invite = { id: string; email: string; status: string; created_at: string };

// A reasonable default set of time zones, with the browser's TZ pulled to the top.
const FALLBACK_TZS = [
  "UTC",
  "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Tokyo", "Asia/Hong_Kong",
  "Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Moscow",
  "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles",
  "America/Sao_Paulo", "Australia/Sydney", "Pacific/Auckland",
];
function getAllTimezones(): string[] {
  type IntlMaybe = typeof Intl & { supportedValuesOf?: (k: string) => string[] };
  const intl = Intl as IntlMaybe;
  if (typeof intl.supportedValuesOf === "function") {
    try { return intl.supportedValuesOf("timeZone"); } catch { /* noop */ }
  }
  return FALLBACK_TZS;
}

function UnitSettingsPage() {
  const { unitId } = useParams({ from: "/_authenticated/app/u/$unitId/settings" });
  const qc = useQueryClient();
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.id ?? null)); }, []);

  const { data: unit } = useQuery({
    queryKey: ["unit", unitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("units").select("id, name, default_currency, default_timezone").eq("id", unitId).single();
      if (error) throw error;
      return data;
    },
  });

  // Fetch member rows, then their profiles separately (no FK declared between
  // unit_members.user_id and profiles.id, so PostgREST embeds return empty).
  const { data: members = [], isLoading: membersLoading } = useQuery({
    queryKey: ["members-detail", unitId],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("unit_members")
        .select("user_id, role")
        .eq("unit_id", unitId);
      if (error) throw error;
      const memberRows = (rows ?? []) as MemberRow[];
      if (memberRows.length === 0) return [] as Member[];

      const ids = memberRows.map((r) => r.user_id);
      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .in("id", ids);
      if (pErr) throw pErr;
      const byId = new Map<string, Profile>((profiles ?? []).map((p) => [p.id, p as Profile]));
      return memberRows.map((r) => ({ ...r, profile: byId.get(r.user_id) ?? null }));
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

  const timezones = useMemo(() => {
    const all = getAllTimezones();
    const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const top = Array.from(new Set([browserTz, "UTC"].filter(Boolean))) as string[];
    const rest = all.filter((t) => !top.includes(t));
    return { top, rest };
  }, []);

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
    const name = m.profile?.display_name ?? m.profile?.email ?? "member";
    toast(`Removed ${name}`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: iErr } = await supabase.rpc("add_unit_member", {
            _unit_id: unitId,
            _user_id: m.user_id,
            _role: m.role,
          });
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

  const setDefaultTimezone = async (tz: string) => {
    const { error } = await supabase.from("units").update({ default_timezone: tz }).eq("id", unitId);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["unit", unitId] });
    toast.success(`Default time zone set to ${tz}`);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-6 py-4">
          <Link to="/app">
            <Button variant="ghost" size="sm"><ArrowLeft className="h-4 w-4" /></Button>
          </Link>
          <div>
            <div className="text-lg font-semibold">{unit?.name ?? "…"}</div>
            <div className="text-xs text-muted-foreground">Nook settings</div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-8 space-y-8">
        <section>
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">Preferences</h2>
          <div className="space-y-2">
            <div className="rounded-lg border border-border bg-card p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-medium">Default currency</div>
                <div className="text-xs text-muted-foreground">Used as the default when adding expenses.</div>
              </div>
              <Select
                value={unit?.default_currency ?? "INR"}
                onValueChange={setDefaultCurrency}
                disabled={!isOwner}
              >
                <SelectTrigger className="w-36 shrink-0"><SelectValue /></SelectTrigger>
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

            <div className="rounded-lg border border-border bg-card p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="font-medium">Default time zone</div>
                <div className="text-xs text-muted-foreground">Used for events, tasks, and reminders.</div>
              </div>
              <Select
                value={unit?.default_timezone ?? "UTC"}
                onValueChange={setDefaultTimezone}
                disabled={!isOwner}
              >
                <SelectTrigger className="w-56 shrink-0"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72">
                  {timezones.top.map((tz) => (
                    <SelectItem key={tz} value={tz}>{tz}</SelectItem>
                  ))}
                  <SelectSeparator />
                  {timezones.rest.map((tz) => (
                    <SelectItem key={tz} value={tz}>{tz}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>

        <ExpenseCategoriesSettings unitId={unitId} isOwner={isOwner} />


        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium text-muted-foreground">Members</h2>
            {isOwner && (
              <InviteMemberDialog
                unitId={unitId}
                inviterId={me}
                trigger={
                  <Button size="sm"><UserPlus className="h-4 w-4" /> Add member</Button>
                }
              />
            )}
          </div>

          {membersLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <>
              {isOwner && members.length <= 1 && (
                <div className="mb-3 rounded-lg border border-dashed border-border bg-muted/30 p-4 text-sm text-muted-foreground">
                  You're the only member here. Tap <strong>Add member</strong> to add your partner.
                </div>
              )}
              <div className="space-y-2">
                {members.map((m, idx) => (
                  <div key={m.user_id} className="flex items-center justify-between rounded-lg border border-border bg-card p-3">
                    <div className="min-w-0">
                      <div className="font-medium truncate">
                        <span className="text-muted-foreground">Member {idx + 1}:</span>{" "}
                        {m.profile?.email ?? "Unknown"}
                        {m.user_id === me && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>
                        )}
                      </div>
                      {m.profile?.display_name && (
                        <div className="text-xs text-muted-foreground truncate">{m.profile.display_name}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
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
            </>
          )}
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
      </main>
    </div>
  );
}
