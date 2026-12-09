import { entryHref } from "@/lib/playerPages";
import { findPlayers } from "@/lib/toplistSearch";
import { formatNumber, type Toplist } from "@/lib/toplistsBuild";
import { listIcon } from "./anchors";

const MAX = 10;

/** "Finn spiller": each match with their place in every list. A place opens that list at their row. */
export default function PlayerResults({
  lists,
  query,
  onSelect,
}: {
  lists: Toplist[];
  query: string;
  onSelect: (key: Toplist["key"], tag: string) => void;
}) {
  const players = findPlayers(lists, query);
  if (players.length === 0) return <p>Fant ingen spillere som heter «{query.trim()}».</p>;
  return (
    <>
      {players.slice(0, MAX).map(({ entry, placings }) => (
        <article key={entry.tag} className="toplist-player">
          <h3>
            <a href={entryHref(entry)}>{entry.name}</a>
            {entry.inGameName && <span className="toplist-ingame"> ({entry.inGameName})</span>}
          </h3>
          <div className="toplist-sub">
            {entry.tag}
            {entry.club && <> · {entry.club}</>}
            {entry.miniOf && <> · mini av {entry.miniOf}</>}
          </div>
          <ul>
            {placings.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={() => onSelect(p.key, entry.tag)}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
                  <img src={listIcon(p.key)} alt="" />
                  <span>
                    <span className="toplist-player-list">{p.title}</span>
                    <b>{p.place}. plass</b>{" "}
                    <span className="toplist-sub">
                      {p.entry.display ?? formatNumber(p.entry.value)}
                      {p.key === "total" && " poeng"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </article>
      ))}
      {players.length > MAX && <p className="toplist-sub">Viser {MAX} av {players.length} treff.</p>}
    </>
  );
}
