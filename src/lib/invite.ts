import { supabase } from "@/integrations/supabase/client";

export const PENDING_INVITE_KEY = "pending_invite_ref";

/** Stash a referral token so we can redeem it after sign-up / email confirmation. */
export function stashPendingInvite(token: string) {
  try { localStorage.setItem(PENDING_INVITE_KEY, token); } catch { /* ignore */ }
}

export function readPendingInvite(): string | null {
  try { return localStorage.getItem(PENDING_INVITE_KEY); } catch { return null; }
}

export function clearPendingInvite() {
  try { localStorage.removeItem(PENDING_INVITE_KEY); } catch { /* ignore */ }
}

/**
 * Redeem an invite token for the current signed-in user.
 * Returns the unit_id joined, or null if no token / failed.
 */
export async function redeemInvite(token: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("accept_invite_by_token", { _token: token });
  if (error) {
    // Don't throw — caller decides whether to surface
    console.warn("Invite redeem failed:", error.message);
    return null;
  }
  return (data as string) ?? null;
}
