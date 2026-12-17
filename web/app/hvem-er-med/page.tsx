import type { Metadata } from "next";
import { getPlayerIndex } from "@/lib/pageIndex";
import { getSitePlayers } from "@/lib/sitePlayers";
import { pageTitle } from "@/lib/slug";
import type { Member } from "@/lib/whoIsIn";
import WhoIsIn from "./WhoIsIn";

// "Hvem er med?": open to everyone, linked from Topplister, Ranked Stats, Ladder and Lobble. Look up a
// name or tag to see if the player is followed, and ask for them to be added if not (the same request
// as on the Sideoversikt; an admin approves it on /admin/tilgang/).

export const metadata: Metadata = {
  title: pageTitle("Hvem er med?"),
  description: "Søk på navn eller tag og se om du er med på Topplister, Ladder, Lobble og Ranked Stats.",
};

const collator = new Intl.Collator("nb", { sensitivity: "base" });

export default async function WhoIsInPage() {
  const [index, players] = await Promise.all([getPlayerIndex(), getSitePlayers()]);
  const byTag = new Map(players.map((p) => [p.tag, p]));
  const members = index
    .map((p): Member => ({
      tag: p.tag,
      name: p.name,
      href: p.href,
      inGameName: p.inGameName,
      iconId: p.iconId,
      nicknames: p.nicknames,
      ranked: Boolean(byTag.get(p.tag)?.ranked),
      minis: (byTag.get(p.tag)?.minis ?? []).map((m) => ({ tag: m.tag, name: m.name })),
    }))
    .sort((a, b) => collator.compare(a.name, b.name));

  return (
    <>
      <h2>Hvem er med?</h2>
      <p>
        Alle på lista er med på <a href="/topplister/">Topplister</a>,{" "}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- static page, served from docs/ by Caddy */}
        <a href="/ladder/">Ladder</a> og{" "}
        <a href="/lobble/">Lobble</a>. De som er merket «ranked» følges også på{" "}
        <a href="/rankedstats/stats.html">Ranked Stats</a>. Er du ikke med, kan du{" "}
        <a href="#mangler">be om å bli lagt til</a>.
      </p>
      <WhoIsIn members={members} />
    </>
  );
}
