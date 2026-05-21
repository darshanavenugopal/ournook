import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type SessionUser = { id: string; email: string } | null;

/** Subscribes to Supabase auth state and exposes the current user. */
export function useSessionUser() {
  const [user, setUser] = useState<SessionUser>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const u = data.session?.user;
      setUser(u ? { id: u.id, email: u.email ?? "" } : null);
      setReady(true);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user;
      setUser(u ? { id: u.id, email: u.email ?? "" } : null);
      setReady(true);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  return { user, ready };
}

/** Loads the current user's profile (display_name, email). */
export function useProfile() {
  const { user } = useSessionUser();
  const query = useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .eq("id", user!.id)
        .single();
      if (error) throw error;
      return data as { id: string; display_name: string | null; email: string };
    },
  });
  const displayName =
    query.data?.display_name?.trim() ||
    (user?.email ? user.email.split("@")[0] : "");
  return { user, profile: query.data, displayName, ...query };
}
