import type { Metadata } from "next";
import Link from "next/link";
import { getToplists } from "@/lib/toplists";
import { packLists } from "@/lib/toplistsWire";
import { pageTitle } from "@/lib/slug";
import AddPlayersBox from "./AddPlayersBox";
import ToplistsView from "./ToplistsView";

// Topplister: the top players in 3v3 wins, Showdown wins, trophies, fame and highest ranked elo and more, among
// everyone on the wiki, the ranked roster and the extra players editors add here. Numbers are
// refreshed once a day by rankedstats/toplists.py (lib/toplists.ts).

export const metadata: Metadata = { title: pageTitle("Topplister") };

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("nb-NO", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Oslo",
  }).format(new Date(iso));
}

export default async function ToplistsPage() {
  const data = await getToplists();
  return (
    <>
      {/* Editors: the shared add-player box (also on /spillere/), opened from the page bar. */}
      <AddPlayersBox />

      <h2>Topplister</h2>
      <p className="toplist-meta">
        De beste norske spillerne i hver kategori. {data.accounts} spillere · Oppdatert{" "}
        {data.updatedAt ? formatDate(data.updatedAt) : "ikke ennå"} · <Link href="/topplister/arkiv/">Tidligere år</Link> ·{" "}
        <Link href="/topplister/historie/">Leaderboard-historie</Link> · <Link href="/hvem-er-med/">Hvem er med?</Link>
      </p>

      <ToplistsView
        wire={packLists(data.lists, data.listsWithMinis)}
        miniCount={data.miniCount}
        extra={{ brawlerCount: data.brawlerCount, buffieBrawlers: data.buffieBrawlers }}
      />

      <details className="toplist-about">
        <summary>Om topplistene</summary>
        <p>
          Tallene hentes automatisk fra Brawl Stars hver morgen, og nye spillere får tall med en gang. Listene tar med
          alle som har en Brawl Stars-tag på wiki-siden sin, alle som følges på{" "}
          <a href="/rankedstats/stats.html">ranked-siden</a>, og spillere redaktørene har lagt til her.
        </p>
        {data.miniCount > 0 && (
          <p>
            «Ta med minis» teller med {data.miniCount} mini-kontoer til spillerne på ranked-siden: 3v3-seire,
            Showdown-seire og XP legges til hovedkontoen, og i de andre listene står miniene for seg selv. Minis
            får ikke egen plass i Totalt.
          </p>
        )}
      </details>
    </>
  );
}
