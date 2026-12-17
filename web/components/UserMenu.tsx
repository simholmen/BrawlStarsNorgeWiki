"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getBrowserClient } from "@/lib/supabase/browser";
import { isEditor, useViewer } from "@/lib/useViewer";
import { startDiscordLogin } from "@/lib/discordLogin";

// The site menu: one hamburger button in the header for everyone, on phone and desktop. The panel
// holds login state (log in, or who you are + log out), the wiki/ranked switch, and the editor and
// admin links for those who have them. A client component on purpose: wiki pages stay fully
// prerendered (no cookies read on the server), and the login part fills in after load.
// variant "avatar" (Lobble's top bar): the button is the profile picture instead of the hamburger
// (still the hamburger while logged out), same panel minus the editor/admin links.

export default function UserMenu({ variant = "hamburger" }: { variant?: "hamburger" | "avatar" }) {
  const viewer = useViewer();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const isAdmin = viewer.status === "in" && viewer.role === "admin";

  useEffect(() => {
    if (!isAdmin) return;
    // Editor access and players to add (/admin/tilgang/), counted together.
    const db = getBrowserClient();
    const count = (table: string) =>
      db.from(table).select("id", { count: "exact", head: true }).eq("status", "pending").then(({ count }) => count ?? 0);
    Promise.all([count("access_requests"), count("player_requests")]).then(([a, b]) => setPending(a + b));
  }, [isAdmin]);

  // Close on outside click and Escape (menu links close it themselves via onClick).
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  // Read the URL only when the panel is open (always after a click, in the browser). usePathname()
  // here would block prerendering of every page, since this sits in the root layout.
  const pathname = open ? window.location.pathname : "";
  const loginHref = `/logg-inn/?next=${encodeURIComponent(pathname || "/wiki/")}`;

  return (
    <div className="site-menu" ref={root}>
      <button
        type="button"
        className={variant === "avatar" ? "site-menu-button site-menu-button-avatar" : "site-menu-button"}
        aria-label={open ? "Lukk meny" : "Åpne meny"}
        aria-expanded={open}
        aria-controls="site-menu-panel"
        onClick={() => setOpen((o) => !o)}
      >
        {variant === "avatar" && viewer.status === "in" ? (
          viewer.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- external avatar
            <img src={viewer.avatar} alt="" width={34} height={34} referrerPolicy="no-referrer" />
          ) : (
            <span className="site-menu-avatar-fallback" aria-hidden>
              {viewer.name.slice(0, 1).toUpperCase()}
            </span>
          )
        ) : (
          <span className="site-menu-bars" aria-hidden>
            <span />
            <span />
            <span />
          </span>
        )}
        {isAdmin && pending > 0 && <span className="site-menu-dot" aria-hidden />}
      </button>

      {open && (
        <nav id="site-menu-panel" className="site-menu-panel" aria-label="Meny">
          <div className="site-menu-section site-menu-account">
            {viewer.status === "loading" && <span className="site-menu-muted">Laster …</span>}
            {viewer.status === "out" &&
              (variant === "avatar" ? (
                // Lobble: straight to Discord and back here, not via the wiki's /logg-inn/ page.
                <a
                  href={loginHref}
                  className="site-menu-login"
                  onClick={(e) => {
                    e.preventDefault();
                    startDiscordLogin(window.location.pathname).then((ok) => {
                      if (!ok) router.push(loginHref); // fall back to the login page
                    });
                  }}
                >
                  Logg inn med Discord
                </a>
              ) : (
                <a href={loginHref} className="site-menu-login">
                  Logg inn med Discord
                </a>
              ))}
            {viewer.status === "in" && (
              // In Lobble the top section is your Lobble profile; on the wiki it's your account.
              <Link href={variant === "avatar" ? "/lobble/spiller/" : "/konto/"} className="site-menu-user" onClick={close}>
                {viewer.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external avatar
                  <img src={viewer.avatar} alt="" width={32} height={32} referrerPolicy="no-referrer" />
                ) : (
                  <span className="site-menu-avatar-fallback" aria-hidden>
                    {viewer.name.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span>
                  <strong>{viewer.name}</strong>
                  <span className="site-menu-muted">
                    {variant === "avatar"
                      ? "Min Lobble-profil"
                      : `${viewer.role === "admin" ? "Admin" : viewer.role === "editor" ? "Redaktør" : "Innlogget"} · Min konto`}
                  </span>
                </span>
              </Link>
            )}
          </div>

          <div className="site-menu-section">
            <Link href="/wiki/" onClick={close} aria-current={pathname === "/wiki/" ? "page" : undefined}>
              Wiki
            </Link>
            <Link
              href="/diverse/oversikt/"
              onClick={close}
              className="site-menu-sub"
              aria-current={pathname === "/diverse/oversikt/" ? "page" : undefined}
            >
              Sideoversikt
            </Link>
            <Link
              href="/topplister/"
              onClick={close}
              className="site-menu-sub"
              aria-current={pathname === "/topplister/" ? "page" : undefined}
            >
              Topplister
            </Link>
            <Link
              href="/hvem-er-med/"
              onClick={close}
              className="site-menu-sub"
              aria-current={pathname === "/hvem-er-med/" ? "page" : undefined}
            >
              Hvem er med?
            </Link>
            {/* Static pages (served from docs/ by Caddy), so plain links, not next/link. */}
            <a href="/rankedstats/stats.html">Ranked stats</a>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- static page, see above */}
            <a href="/ladder/">Ladder</a>
            {/* Own look (app/lobble/), so a full page load like the ranked page. */}
            <a href="/lobble/" aria-current={pathname.startsWith("/lobble/") ? "page" : undefined}>
              Lobble
            </a>
          </div>

          {/* Editor tools aren't relevant inside Lobble (variant "avatar"). */}
          {isEditor(viewer) && variant !== "avatar" && (
            <div className="site-menu-section">
              <Link href="/spillere/" onClick={close}>
                Legg til spillere
              </Link>
              <Link href="/historikk/" onClick={close}>
                Historikk
              </Link>
              {isAdmin && (
                <a href="/admin/tilgang/">
                  Admin{pending > 0 && <span className="user-menu-badge">{pending}</span>}
                </a>
              )}
            </div>
          )}

          <div className="site-menu-section">
            <Link href="/personvern/" onClick={close} aria-current={pathname === "/personvern/" ? "page" : undefined}>
              Personvern
            </Link>
            {/* In Lobble the editor tools are hidden, so Admin goes here, apart from the Lobble links. */}
            {isAdmin && variant === "avatar" && (
              <a href="/admin/tilgang/">
                Admin{pending > 0 && <span className="user-menu-badge">{pending}</span>}
              </a>
            )}
          </div>

          {viewer.status === "in" && (
            <div className="site-menu-section">
              <form method="post" action="/auth/logg-ut/">
                {pathname.startsWith("/lobble/") && <input type="hidden" name="next" value="/lobble/" />}
                <button type="submit" className="site-menu-logout">
                  Logg ut
                </button>
              </form>
            </div>
          )}
        </nav>
      )}
    </div>
  );
}
