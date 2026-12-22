"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import UserMenu from "@/components/UserMenu";
import { SEASON_ICON } from "@/lib/lobbleSeason";
import { useSeason } from "./useSeason";

// Lobble's own top bar: the logo, Spill / Topplista / Om, and the site menu behind the profile picture.

const LINKS = [
  { href: "/lobble/", label: "Spill" },
  { href: "/lobble/topplister/", label: "Topplista" },
  { href: "/lobble/om/", label: "Om" },
];

export default function LobbleNav() {
  const pathname = usePathname();
  const season = useSeason();
  return (
    <header className="lb-top">
      <Link href="/lobble/" className="lb-logo" aria-label="Lobble – dagens spill">
        {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
        <img src={season ? SEASON_ICON[season] : "/images/lobble.svg"} alt="" width={36} height={36} />
        <span>Lobble</span>
      </Link>
      <nav className="lb-nav" aria-label="Lobble">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
      </nav>
      {/* Same panel as the wiki's menu: account, Wiki / Ranked stats / Lobble, editor links, log out. */}
      <UserMenu variant="avatar" />
    </header>
  );
}
