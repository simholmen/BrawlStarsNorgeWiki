"use client";

import { useState, type ReactNode } from "react";
import { startDiscordLogin } from "@/lib/discordLogin";
import { track } from "@/lib/analytics";

// "Logg inn med Discord" inside Lobble: straight to Discord and back to the same Lobble page,
// without the wiki's /logg-inn/ page in between. Back on /lobble/, LobbleGame claims today's
// anonymous play for the account (lobble_claim), so you land on your own result.

export default function LobbleLogin({
  className = "lb-button lb-button-discord",
  from,
  children = "Logg inn med Discord",
}: {
  className?: string;
  /** Where the click came from, for analytics (lobble_login_clicked). */
  from?: string;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function login() {
    setBusy(true);
    setError(false);
    track("lobble_login_clicked", from ? { from } : undefined);
    const ok = await startDiscordLogin(window.location.pathname);
    if (!ok) {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={login} disabled={busy}>
        {busy ? "Sender deg til Discord …" : children}
      </button>
      {error && <p className="lb-error">Fikk ikke startet innloggingen. Prøv igjen.</p>}
    </>
  );
}
