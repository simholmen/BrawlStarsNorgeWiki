"use client";

import { useMemo, useState } from "react";
import type { PlayerListEntry } from "@/lib/pageIndex";
import { profileIconUrl } from "@/lib/playerPages";

// "Spillere" on the Sideoversikt: every player, by letter, with a filter (name, in-game name, nickname or tag)
// and "Med wiki-side". The full list is rendered on the server; the filter works in the browser.

const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ"];
/** Names that don't start with a letter (numbers, symbols). */
const OTHER = "#";

const fold = (s: string) => s.toLocaleLowerCase("nb").trim();
const anchor = (letter: string) => `bokstav-${letter === OTHER ? "annet" : letter}`;

function letterOf(name: string): string {
  const first = name.trim()[0]?.toLocaleUpperCase("nb") ?? "";
  return LETTERS.includes(first) ? first : OTHER;
}

function matches(p: PlayerListEntry, q: string): boolean {
  if (!q) return true;
  const bare = q.replace(/^#/, "");
  const squeeze = (s: string) => s.replace(/\s+/g, "");
  return [p.name, p.inGameName ?? "", ...p.nicknames, p.tag.slice(1)].some((n) => squeeze(fold(n)).includes(squeeze(bare)));
}

export default function PlayerDirectory({ players }: { players: PlayerListEntry[] }) {
  const [query, setQuery] = useState("");
  const [onlyWiki, setOnlyWiki] = useState(false);
  const q = fold(query);
  const shown = useMemo(
    () => players.filter((p) => (!onlyWiki || p.hasWiki) && matches(p, q)),
    [players, onlyWiki, q],
  );
  const groups = useMemo(() => {
    const byLetter = new Map<string, PlayerListEntry[]>();
    for (const p of shown) {
      const l = letterOf(p.name);
      byLetter.set(l, [...(byLetter.get(l) ?? []), p]);
    }
    return [...LETTERS, OTHER].filter((l) => byLetter.has(l)).map((l) => [l, byLetter.get(l)!] as const);
  }, [shown]);
  const wikiCount = players.filter((p) => p.hasWiki).length;

  return (
    <div className="pd">
      <div className="pd-toolbar">
        <input
          type="search"
          className="pd-search"
          placeholder="Finn spiller: navn, ingame-navn eller tag"
          aria-label="Finn spiller"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="pd-filter" role="group" aria-label="Vis">
          <button type="button" aria-pressed={!onlyWiki} onClick={() => setOnlyWiki(false)}>
            Alle <span>{players.length}</span>
          </button>
          <button type="button" aria-pressed={onlyWiki} onClick={() => setOnlyWiki(true)}>
            Med wiki-side <span>{wikiCount}</span>
          </button>
        </div>
      </div>

      {!q && (
        <nav className="pd-letters" aria-label="Bokstaver">
          {[...LETTERS, OTHER].map((l) =>
            groups.some(([g]) => g === l) ? (
              <a key={l} href={`#${anchor(l)}`}>
                {l}
              </a>
            ) : (
              <span key={l} aria-hidden="true">
                {l}
              </span>
            ),
          )}
        </nav>
      )}

      {q && (
        <p className="pd-count" aria-live="polite">
          {shown.length === 0 ? (
            <>
              Ingen spillere passer. <a href="#mangler">Be om å få dem lagt til</a>.
            </>
          ) : (
            `${shown.length} ${shown.length === 1 ? "spiller" : "spillere"}`
          )}
        </p>
      )}

      {groups.map(([letter, list]) => (
        <section key={letter} className="pd-group" aria-labelledby={anchor(letter)}>
          <h3 id={anchor(letter)}>{letter}</h3>
          <ul className="pd-list">
            {list.map((p) => (
              <li key={p.tag}>
                <a href={p.href}>
                  {p.iconId ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Brawlify's CDN, as on the ranked page
                    <img src={profileIconUrl(p.iconId)} alt="" loading="lazy" width={36} height={36} />
                  ) : (
                    <span className="pd-icon-none" aria-hidden="true">
                      {p.name.trim()[0]?.toLocaleUpperCase("nb")}
                    </span>
                  )}
                  <span className="pd-text">
                    <span className="pd-name">
                      {p.name}
                      {p.hasWiki && <span className="pd-wiki">wiki</span>}
                    </span>
                    <span className="pd-sub">
                      {[p.inGameName && p.inGameName !== p.name ? p.inGameName : null, p.club].filter(Boolean).join(" · ") ||
                        p.tag}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
