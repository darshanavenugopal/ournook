import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Apple, Calendar as CalendarIcon, Copy, Mail, RefreshCw, Rss } from "lucide-react";
import { toast } from "sonner";

type Props = {
  unitName?: string | null;
  trigger?: React.ReactNode;
};

type UnitOpt = { id: string; name: string };

export function SubscribeCalendarDialog({ unitName, trigger }: Props) {
  const [open, setOpen] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [selectedUnits, setSelectedUnits] = useState<string[] | null>(null);
  const [alarmOn, setAlarmOn] = useState(true);
  const qc = useQueryClient();

  const { data: token, isLoading: tokenLoading } = useQuery({
    queryKey: ["calendar-feed-token"],
    enabled: open,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("profiles")
        .select("calendar_feed_token")
        .eq("id", uid)
        .single();
      if (error) throw error;
      return data.calendar_feed_token as string;
    },
  });

  const { data: units = [] } = useQuery({
    queryKey: ["my-units"],
    enabled: open,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) return [] as UnitOpt[];
      const { data, error } = await supabase
        .from("unit_members")
        .select("unit_id, units(id, name)")
        .eq("user_id", uid);
      if (error) throw error;
      const rows = (data ?? []) as unknown as Array<{ units: UnitOpt | null }>;
      return rows.map((r) => r.units).filter(Boolean) as UnitOpt[];
    },
  });

  // Initialize selection once units are loaded
  useEffect(() => {
    if (selectedUnits === null && units.length > 0) {
      setSelectedUnits(units.map((u) => u.id));
    }
  }, [units, selectedUnits]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const calName = `Our Nook${unitName ? ` — ${unitName}` : ""}`;

  const { httpsUrl, webcalUrl, outlookUrl } = useMemo(() => {
    if (!token) return { httpsUrl: "", webcalUrl: "", outlookUrl: "" };
    const params = new URLSearchParams();
    const allSelected =
      !selectedUnits || units.length === 0 || selectedUnits.length === units.length;
    if (!allSelected && selectedUnits && selectedUnits.length > 0) {
      params.set("units", selectedUnits.join(","));
    }
    if (!alarmOn) params.set("alarm", "0");
    const qs = params.toString();
    const base = `${origin}/api/public/calendar/${token}/ics`;
    const https = qs ? `${base}?${qs}` : base;
    return {
      httpsUrl: https,
      webcalUrl: https.replace(/^https?:/, "webcal:"),
      outlookUrl: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(
        https,
      )}&name=${encodeURIComponent(calName)}`,
    };
  }, [token, origin, selectedUnits, units.length, alarmOn, calName]);

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Copy failed — select the URL and copy manually.");
    }
  };

  const regenerate = async () => {
    setRegenerating(true);
    const { data: newToken, error } = await supabase.rpc("regenerate_calendar_feed_token");
    setRegenerating(false);
    setConfirmRegen(false);
    if (error) return toast.error(error.message);
    qc.setQueryData(["calendar-feed-token"], newToken);
    toast.success("Old link disabled. New link is live.");
  };

  const toggleUnit = (id: string, checked: boolean) => {
    setSelectedUnits((prev) => {
      const base = prev ?? units.map((u) => u.id);
      if (checked) return Array.from(new Set([...base, id]));
      const next = base.filter((x) => x !== id);
      return next.length > 0 ? next : base; // keep at least one
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setConfirmRegen(false); }}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm" title="Subscribe in your calendar app">
            <Rss className="h-3.5 w-3.5" /> Subscribe
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Subscribe in your calendar</DialogTitle>
        </DialogHeader>

        {tokenLoading || !token ? (
          <p className="text-sm text-muted-foreground">Loading your feed link…</p>
        ) : (
          <div className="space-y-4">
            {units.length > 1 && (
              <div className="space-y-2">
                <Label className="text-xs">Include in this feed</Label>
                <div className="space-y-1.5 rounded-md border border-border bg-card p-2">
                  {units.map((u) => {
                    const checked = (selectedUnits ?? units.map((x) => x.id)).includes(u.id);
                    return (
                      <label key={u.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => toggleUnit(u.id, !!v)}
                        />
                        <span>{u.name}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="pl-1 text-xs text-muted-foreground">
                  Pick which nooks appear in this calendar feed.
                </p>
              </div>
            )}

            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={alarmOn} onCheckedChange={(v) => setAlarmOn(!!v)} />
              <span>Add a 15-min reminder to events</span>
            </label>

            <div className="space-y-1.5">
              <Label htmlFor="feed-url" className="text-xs">Feed URL</Label>
              <div className="flex gap-2">
                <Input id="feed-url" readOnly value={webcalUrl} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <Button type="button" variant="outline" size="icon" onClick={() => copy(webcalUrl, "Link")} title="Copy link">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <a href={webcalUrl}>
                <Button type="button" variant="outline" className="w-full justify-start">
                  <Apple className="h-4 w-4" /> Add to Apple Calendar
                </Button>
              </a>

              <div className="flex gap-2">
                <a
                  href="https://calendar.google.com/calendar/u/0/r/settings/addbyurl"
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1"
                >
                  <Button type="button" variant="outline" className="w-full justify-start">
                    <CalendarIcon className="h-4 w-4" /> Add to Google Calendar
                  </Button>
                </a>
                <Button type="button" variant="outline" size="icon" onClick={() => copy(httpsUrl, "https URL")} title="Copy https URL for Google">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <p className="pl-1 text-xs text-muted-foreground">
                Google needs the <span className="font-mono">https://</span> URL — tap the copy button, then paste into "URL of calendar".
              </p>

              <a href={outlookUrl} target="_blank" rel="noreferrer">
                <Button type="button" variant="outline" className="w-full justify-start">
                  <Mail className="h-4 w-4" /> Add to Outlook
                </Button>
              </a>
            </div>

            <div className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
              Read-only feed. Calendars refresh on their own schedule (usually every few hours).
              Keep this link private — anyone with it can see your events.
            </div>

            <div className="border-t border-border pt-3">
              {confirmRegen ? (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    This disables the old link. Any existing subscriptions will stop syncing and need to be re-added.
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmRegen(false)} disabled={regenerating}>
                      Cancel
                    </Button>
                    <Button type="button" size="sm" variant="destructive" onClick={regenerate} disabled={regenerating}>
                      {regenerating ? "Regenerating…" : "Yes, regenerate"}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmRegen(true)}>
                  <RefreshCw className="h-3.5 w-3.5" /> Regenerate link
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
