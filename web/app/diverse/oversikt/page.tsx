import type { Metadata } from "next";
import { getPageIndex, getPlayerIndex, type PageEntry } from "@/lib/pageIndex";
import { SITE_TITLE } from "@/lib/slug";
import RequestPlayer from "@/components/players/RequestPlayer";
import PlayerDirectory from "./PlayerDirectory";

// Sideoversikt: everything on the site, generated, nothing listed by hand. The pages (clubs from the
// database, the rest from docs/diverse/ and lib/pageIndex.ts), then every player (lib/sitePlayers.ts:
// wiki people link to their wiki page, the rest to /spiller/<TAG>/), then "Mangler du?". Refreshed
// when pages or players change (the "people"/"clubs"/"toplists" cache tags).

export const metadata: Metadata = { title: `Sideoversikt - ${SITE_TITLE}` };

const collator = new Intl.Collator("nb", { sensitivity: "base" });

export default async function Oversikt() {
  const [{ entries }, players] = await Promise.all([getPageIndex(), getPlayerIndex()]);
  const clubs = entries.filter((e) => e.kind === "klubb");
  const pages = entries.filter((e) => e.kind === "side");
  const sorted = [...players].sort((a, b) => collator.compare(a.name, b.name));

  return (
    <>
      <div className="infobox">
        <div className="infobox-title">Sideoversikt</div>
        {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
        <img src="/images/bsnorge.svg" alt="" />
        <table>
          <tbody>
            <tr>
              <th>Spillere</th>
              <td>
                <a href="#spillere">{players.length}</a>
              </td>
            </tr>
            <tr>
              <th>Med wiki-side</th>
              <td>{players.filter((p) => p.hasWiki).length}</td>
            </tr>
            <tr>
              <th>Klubber</th>
              <td>
                <a href="#klubber">{clubs.length}</a>
              </td>
            </tr>
            <tr>
              <th>Andre sider</th>
              <td>
                <a href="#sider">{pages.length}</a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2 id="Sideoversikt">Sideoversikt</h2>
      <p>
        Alt på nettsiden på ett sted: sidene, klubbene og alle spillerne. Hver spiller har en egen side med badges og
        tall fra Brawl Stars, og noen har en wiki-side med mer om seg. Mangler noen?{" "}
        <a href="#mangler">Be om å få dem lagt til</a>.
      </p>

      <h2 id="sider">Sider</h2>
      <PageTiles entries={pages} />
      <h3 id="klubber">Klubber</h3>
      <PageTiles entries={clubs} />

      <h2 id="spillere">Spillere</h2>
      <PlayerDirectory players={sorted} />

      <h2 id="mangler">Mangler du, eller noen du kjenner?</h2>
      <p>
        Skriv inn taggen fra Brawl Stars-profilen og navnet spilleren skal vises med. Du trenger ikke logge inn. En
        admin ser på forespørselen, og når den er godkjent kommer spilleren på Topplister og får sin egen side.
      </p>
      <RequestPlayer via="sideoversikt" />
    </>
  );
}

function PageTiles({ entries }: { entries: PageEntry[] }) {
  return (
    <ul className="pd-tiles">
      {entries.map((e) => (
        <li key={e.href}>
          <a href={e.href}>{e.name}</a>
        </li>
      ))}
    </ul>
  );
}
