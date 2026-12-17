"use client";

import { useMemo, useRef, useState } from "react";
import RequestPlayer from "@/components/players/RequestPlayer";
import { profileIconUrl } from "@/lib/playerPages";
import { searchMembers, tagInQuery, type Member } from "@/lib/whoIsIn";

// The search, the list and the request form. A search without hits fills in the form.

export default function WhoIsIn({ members }: { members: Member[] }) {
  const [query, setQuery] = useState("");
  const [onlyRanked, setOnlyRanked] = useState(false);
  /** A player picked in the list: on Ranked Stats the form asks for a mini under them, else for Ranked Stats. */
  const [wanted, setWanted] = useState<Member | null>(null);
  const form = useRef<HTMLHeadingElement>(null);
  const q = query.trim();
  const found = useMemo(() => searchMembers(members, query), [members, query]);
  const shown = onlyRanked ? found.filter((m) => m.ranked) : found;
  const missing = found.length === 0;
  const tag = missing ? tagInQuery(q) : null;

  return (
    <div className="pd">
      <div className="pd-toolbar">
        <input
          type="search"
          className="pd-search"
          placeholder="Søk på navn eller tag"
          aria-label="Søk på navn eller tag"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setWanted(null);
          }}
        />
        <div className="pd-filter" role="group" aria-label="Vis">
          <button type="button" aria-pressed={!onlyRanked} onClick={() => setOnlyRanked(false)}>
            Alle <span>{members.length}</span>
          </button>
          <button type="button" aria-pressed={onlyRanked} onClick={() => setOnlyRanked(true)}>
            Ranked <span>{members.filter((m) => m.ranked).length}</span>
          </button>
        </div>
      </div>

      {/* Always there, so screen readers hear it change. */}
      <p className="pd-count" aria-live="polite">
        {missing
          ? `Fant ingen som passer med «${q}». Send en forespørsel under.`
          : shown.length === 0
            ? "De som passer er med, men følges ikke på Ranked Stats. Velg «Alle» for å be om det."
            : q && `${shown.length} ${shown.length === 1 ? "spiller" : "spillere"} er med`}
      </p>

      <ul className="pd-list">
        {shown.map((m) => (
          <li key={m.tag}>
            <a href={m.href}>
              {m.iconId ? (
                // eslint-disable-next-line @next/next/no-img-element -- Brawlify's CDN, as on the Sideoversikt
                <img src={profileIconUrl(m.iconId)} alt="" loading="lazy" width={36} height={36} />
              ) : (
                <span className="pd-icon-none" aria-hidden="true">
                  {m.name.trim()[0]?.toLocaleUpperCase("nb")}
                </span>
              )}
              <span className="pd-text">
                <span className="pd-name">
                  {m.name}
                  {m.ranked && <span className="pd-wiki">ranked</span>}
                </span>
                <span className="pd-sub">
                  {[m.inGameName !== m.name && m.inGameName, m.tag].filter(Boolean).join(" · ")}
                </span>
                {q &&
                  m.minis
                    .filter((x) => searchMembers([{ ...m, ...x, inGameName: null, nicknames: [], minis: [] }], q).length)
                    .map((x) => (
                      <span key={x.tag} className="pd-sub">
                        Mini: {x.name} · {x.tag}
                      </span>
                    ))}
              </span>
            </a>
            {q && (
              <button
                type="button"
                className="auth-button small secondary pd-ask"
                onClick={() => {
                  setWanted(m);
                  form.current?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                {m.ranked ? "Legg til mini" : "Be om ranked"}
              </button>
            )}
          </li>
        ))}
      </ul>

      <h2 id="mangler" ref={form}>
        {!wanted ? "Ikke med?" : wanted.ranked ? `Ny mini-konto for ${wanted.name}` : `Følg ${wanted.name} på Ranked Stats`}
      </h2>
      <p>
        Skriv inn taggen fra Brawl Stars-profilen og navnet som skal vises. Du trenger ikke logge inn. En admin ser på
        forespørselen, og når den er godkjent kommer spilleren på lista. Er du med, men ikke på Ranked Stats? Huk av for
        det, og send forespørselen med samme tag. Du kan også be om å få lagt til en mini-konto.
      </p>
      <RequestPlayer
        key={wanted ? wanted.tag : missing ? q : ""}
        via="hvem-er-med"
        initialTag={(wanted ? (wanted.ranked ? "" : wanted.tag) : tag)?.slice(1)}
        initialRanked={wanted?.ranked === false}
        initialMainTag={wanted?.ranked ? wanted.tag.slice(1) : undefined}
        initialName={wanted ? (wanted.ranked ? "" : wanted.name.slice(0, 60)) : missing && !tag && !q.startsWith("#") ? q.slice(0, 60) : ""}
      />
    </div>
  );
}
