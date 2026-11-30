"use client";

import { getBrowserClient } from "@/lib/supabase/browser";
import { safeNext } from "@/lib/safeNext";
import { track } from "@/lib/analytics";

/**
 * Send the browser to Discord to log in, and back to `next` (same-site paths only) through
 * /auth/callback/. Used by the /logg-inn/ page and by Lobble, which logs in right where you are
 * instead of going through /logg-inn/. Returns false if it couldn't start (the caller shows an
 * error); on success the browser is already on its way to Discord.
 */
export async function startDiscordLogin(next: string | null | undefined): Promise<boolean> {
  track("login_started");
  const target = safeNext(next);
  const redirectTo = `${window.location.origin}/auth/callback/?next=${encodeURIComponent(target)}`;
  const { error } = await getBrowserClient().auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo, scopes: "identify" },
  });
  return !error;
}
