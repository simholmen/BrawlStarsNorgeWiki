"use client";

import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { entryHref } from "@/lib/playerPages";
import { formatNumber, type Toplist, type ToplistEntry, type TotalPlace } from "@/lib/toplistsBuild";
import { placesOf, totalList } from "@/lib/toplistTotal";
import { setHash, subscribeHash, useHash } from "@/lib/useHash";
import { unpackLists, type ToplistsWire } from "@/lib/toplistsWire";
import { ANCHOR, listIcon } from "./anchors";
import MinisSwitch, { useMinis } from "./MinisSwitch";
import PlayerResults from "./PlayerResults";
import ToplistMenu from "./ToplistMenu";

// The lists on /topplister/ and in the archive: a tile menu, "Finn spiller" and one list at a
// time, picked by the address (#trofeer). A client component so the page sends the lists once as
// data and draws only the top of the open one; the rest is drawn by "Vis alle".

const SHOWN = 25;

const pctFormat = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 });

/** Whole percent, rounded down: 217/218 shows 99 %, only a full part shows 100 %. */
function partPercent(owned: number, max: number): number {
  return owned >= max ? 100 : Math.floor((owned / max) * 100);
}

/**
 * Maxet konto and Totalt: the number is a toggle. Its breakdown is the next table row, shown by CSS
 * while this is open (tr:has(details[open]) + tr), so it gets the full width of the table, also
 * on phones.
 */
function BreakdownToggle({ entry }: { entry: ToplistEntry }) {
  return (
    <details className="toplist-breakdown">
      <summary
        aria-label={
          entry.places
            ? `${entry.value} poeng, vis plassen i hver liste`
            : `${entry.display}, vis hva kontoen har av hver del`
        }
      >
        <span className="toplist-number">{entry.display ?? formatNumber(entry.value)}</span>
      </summary>
    </details>
  );
}

/** Totalt: the player's place in each list. */
function PlacesRow({ places }: { places: TotalPlace[] }) {
  return (
    <tr className="toplist-breakdown-row">
      <td colSpan={3}>
        <ul className="toplist-parts">
          {places.map((p) => (
            <li key={p.key}>
              <span className="toplist-part-label">{p.title}</span>
              <span className="toplist-part-pct">{p.place}.</span>
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

function BreakdownRow({ entry }: { entry: ToplistEntry }) {
  const total = entry.coins;
  return (
    <tr className="toplist-breakdown-row">
      <td colSpan={3}>
        {total && (
          <p className="toplist-coins-total">
            Brukt <b>{formatNumber(total.spent)}</b> av {formatNumber(total.max)} coins
            {total.spent < total.max && (
              <>
                {" "}
                · mangler <b>{formatNumber(total.max - total.spent)}</b>
              </>
            )}
            <span className="toplist-coins-note"> (1 power point = 2 coins)</span>
          </p>
        )}
        <ul className="toplist-parts">
          {entry.breakdown!.map((p) => (
            <li key={p.label} className={p.max > 0 && p.owned >= p.max ? "full" : undefined}>
              <span className="toplist-part-label">{p.label}</span>
              <span className="toplist-part-count">
                {formatNumber(p.owned)}/{formatNumber(p.max)}
              </span>
              <span className="toplist-part-pct">
                {p.max > 0 ? `${pctFormat.format(partPercent(p.owned, p.max))}\u00a0%` : "–"}
              </span>
              {p.coins && p.coins.max > 0 && (
                <span className="toplist-part-coins">
                  {formatNumber(p.coins.spent)} coins
                  {p.coins.spent < p.coins.max && ` · mangler ${formatNumber(p.coins.max - p.coins.spent)}`}
                </span>
              )}
            </li>
          ))}
        </ul>
      </td>
    </tr>
  );
}

/** The row picked from a search result or a person page. */
const MARKED_ID = "valgt-spiller";

function Rows({ entries, marked }: { entries: ToplistEntry[]; marked: string | null }) {
  const places = placesOf(entries);
  return (
    <>
      {entries.map((e, i) => {
        const pos = places[i];
        return (
          <Fragment key={e.tag}>
            <tr id={e.tag === marked ? MARKED_ID : undefined} className={e.tag === marked ? "toplist-marked" : undefined}>
              <td className="toplist-pos">{pos <= 3 ? <span className={`toplist-medal-${pos}`}>{pos}</span> : pos}</td>
              <td>
                <a href={entryHref(e)}>{e.name}</a>
                {e.inGameName && <span className="toplist-ingame"> ({e.inGameName})</span>}
                <div className="toplist-sub">
                  <a href={`https://brawlace.com/players/%23${e.tag.slice(1)}`} className="toplist-tag">
                    {e.tag}
                  </a>
                  {e.club && <> · {e.club}</>}
                  {e.miniOf && <> · mini av {e.miniOf}</>}
                </div>
              </td>
              <td className="toplist-value">
                {e.breakdown || e.places ? (
                  <BreakdownToggle entry={e} />
                ) : (
                  <span className="toplist-number">
                    {e.rankIcon && (
                      // eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy
                      <img
                        src={`/rankedstats/images/ranks/icon_rank_sticker_${e.rankIcon}.png`}
                        alt=""
                        width={18}
                        height={18}
                      />
                    )}
                    {e.display ?? formatNumber(e.value)}
                  </span>
                )}
                {e.detail && <div className="toplist-sub">{e.detail}</div>}
              </td>
            </tr>
            {e.breakdown && <BreakdownRow entry={e} />}
            {e.places && <PlacesRow places={e.places} />}
          </Fragment>
        );
      })}
    </>
  );
}

/** The "?" on the ranked list's header: why some elos are lowered (lib/toplistsBuild.ts fairRankedElo). */
function EloHelp() {
  return (
    <span className="toplist-help" tabIndex={0} role="button" aria-label="Om justert elo">
      ?
      <span className="toplist-help-text" role="tooltip">
        Noen kontoer har en høyeste elo fra det gamle ranked-systemet som er høyere enn ranken de faktisk nådde. For
        å gjøre listen rettferdig teller en elo som når starten på neste rank, som starten på ranken spilleren nådde:
        <span className="toplist-help-floors">
          Diamond I 3 000 · II 3 500 · III 4 000
          <br />
          Mythic I 4 500 · II 5 000 · III 5 500
          <br />
          Legendary I 6 000 · II 6 750 · III 7 500
          <br />
          Masters I 8 250 · II 9 250 · III 10 250 · Pro 11 250
        </span>
        Har vi sett spilleren med høyere elo enn det, teller den i stedet.
        <br />
        Noen få har fått elo-en sin rettet for hånd når den riktige er kjent. Justerte spillere viser «justert fra»
        med tallet profilen deres viser.
      </span>
    </span>
  );
}

/** The "?" on the Maxet konto header: how the % is counted (lib/toplistsBuild.ts maxPoints). */
function MaxedHelp({ brawlers, buffieBrawlers }: { brawlers: number; buffieBrawlers: number }) {
  return (
    <span className="toplist-help" tabIndex={0} role="button" aria-label="Om maxet konto">
      ?
      <span className="toplist-help-text" role="tooltip">
        Alt telles i hva det koster i coins (1 power point = 2 coins):
        <span className="toplist-help-floors">
          nivå 1→11: 15 245 (3 740 PP + 7 765 coins) · star power 2 000 · gadget 1 000 · gear 1 000 (opptil 6) ·
          hypercharge 5 000 · buffie 5 000 (2 000 PP + 1 000 coins)
        </span>
        Prosenten er coinsene kontoen har brukt, delt på det en helt maxet konto ville brukt for alle {brawlers} brawlere som
        kan låses opp nå (brawlere som er annonsert, men ikke kommet ennå, telles ikke). Brawlere kontoen ikke har gir
        0. Buffies telles bare for brawlere som har dem; det oppdages automatisk
        når noen her har låst dem opp ({buffieBrawlers} brawlere så langt).
      </span>
    </span>
  );
}

/** The "?" on the Totalt header: how the points are counted (lib/toplistTotal.ts). */
function TotalHelp() {
  return (
    <span className="toplist-help" tabIndex={0} role="button" aria-label="Om totalt">
      ?
      <span className="toplist-help-text" role="tooltip">
        Plassen i hver av de andre listene lagt sammen: 1. plass gir 1 poeng, 2. plass gir 2, og så videre. Lavest sum
        er best. Den som ikke er på en liste, får plassen etter den siste der. Trykk på poengene for å se plassene.
      </span>
    </span>
  );
}

/** The "?" on the XP-nivå header: what the number is. */
function XpHelp() {
  return (
    <span className="toplist-help" tabIndex={0} role="button" aria-label="Om XP-nivå">
      ?
      <span className="toplist-help-text" role="tooltip">
        XP-nivå er det gamle erfaringsnivået på Brawl Stars-profilen. Spillet viser det knapt lenger, men du får
        fortsatt XP for kampene du spiller, så nivået går sakte oppover. Listen sorteres etter antall XP-poeng (tallet
        under nivået), så to spillere på samme nivå står i riktig rekkefølge.
      </span>
    </span>
  );
}

function ListTable({ list, extra, marked }: { list: Toplist; extra: ToplistsExtra; marked: string | null }) {
  const [showAll, setShowAll] = useState(() => list.entries.findIndex((e) => e.tag === marked) >= SHOWN);
  if (list.entries.length === 0) return <p className="auth-small">Ingen tall ennå.</p>;
  return (
    <>
      <table className="toplist">
        <thead>
          <tr>
            <th className="toplist-pos">#</th>
            <th>Spiller</th>
            <th className="toplist-value">
              {list.key === "total" ? "Poeng" : list.title}
              {list.key === "total" && <TotalHelp />}
              {list.key === "ranked" && <EloHelp />}
              {list.key === "maxed" && <MaxedHelp brawlers={extra.brawlerCount} buffieBrawlers={extra.buffieBrawlers} />}
              {list.key === "experience" && <XpHelp />}
            </th>
          </tr>
        </thead>
        <tbody>
          <Rows entries={showAll ? list.entries : list.entries.slice(0, SHOWN)} marked={marked} />
        </tbody>
      </table>
      {list.entries.length > SHOWN && (
        <button type="button" className="toplist-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? `Vis topp ${SHOWN}` : `Vis alle ${list.entries.length}`}
        </button>
      )}
    </>
  );
}

/** The player in a link from a person page (?spiller=2GY22JUR, anchors.ts listHref), as a tag. */
function linkedPlayer(): string | null {
  const tag = new URLSearchParams(window.location.search).get("spiller");
  return tag && `#${tag}`;
}

export type ToplistsExtra = { brawlerCount: number; buffieBrawlers: number };

export default function ToplistsView({
  wire,
  miniCount,
  extra,
}: {
  wire: ToplistsWire;
  miniCount: number;
  extra: ToplistsExtra;
}) {
  const minis = useMinis() && miniCount > 0;
  const lists = useMemo(() => {
    const unpacked = unpackLists(wire, minis);
    return unpacked.length > 0 ? [totalList(unpacked), ...unpacked] : [];
  }, [wire, minis]);
  const hash = useHash();
  const [query, setQuery] = useState("");
  const linked = useSyncExternalStore(subscribeHash, linkedPlayer, () => null);
  const [picked, setPicked] = useState<string | null>(null);
  const marked = picked ?? linked;
  const section = useRef<HTMLElement>(null);
  const list = lists.find((l) => ANCHOR[l.key] === hash) ?? lists[0];
  const searching = query.trim() !== "";

  // Opened with a list in the address (a shared link): go straight to the list.
  useEffect(() => {
    if (Object.values(ANCHOR).includes(window.location.hash.slice(1))) section.current?.scrollIntoView();
  }, []);

  // Picked from a search result or linked from a person page: show the player's row.
  useEffect(() => {
    if (marked) document.getElementById(MARKED_ID)?.scrollIntoView({ block: "center" });
  }, [marked, hash]);

  function select(key: Toplist["key"], tag: string | null = null) {
    // Without the query: a linked player is only marked until another list is picked.
    setHash(ANCHOR[key]);
    setQuery("");
    setPicked(tag);
    // On phones the list starts below the screen: without this a tap on a tile seems to do nothing.
    const top = section.current?.getBoundingClientRect().top ?? 0;
    if (!tag && top > window.innerHeight * 0.6) section.current?.scrollIntoView({ behavior: "smooth" });
  }

  if (!list) return <p className="auth-small">Ingen tall ennå.</p>;
  return (
    <>
      <ToplistMenu lists={lists} active={searching ? null : list.key} onSelect={select} />
      <div className="toplist-tools">
        <input
          type="search"
          className="toplist-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Finn spiller (navn eller tag)"
          aria-label="Finn spiller"
        />
        {miniCount > 0 && <MinisSwitch count={miniCount} on={minis} />}
      </div>
      <section ref={section} className="toplist-section">
        {searching ? (
          <PlayerResults lists={lists} query={query} onSelect={select} />
        ) : (
          <>
            <h2 className="toplist-heading">
              {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
              <img src={listIcon(list.key)} alt="" />
              {list.title}
            </h2>
            <ListTable key={`${list.key} ${marked}`} list={list} extra={extra} marked={marked} />
          </>
        )}
      </section>
    </>
  );
}
