import type { Metadata } from "next";
import Link from "next/link";
import {
  buildNameLinks,
  linkOf,
  regulars,
  reigns,
  shortName,
  shownDate,
  type NameLinks,
  type ShotEntry,
} from "@/lib/leaderboardHistory";
import { getLeaderboardShots, getToday, type LeaderboardShot } from "@/lib/leaderboardShots";
import { getPlayerIndex, getSearchIndex } from "@/lib/pageIndex";
import { SITE_TITLE } from "@/lib/slug";
import { formatNumber } from "@/lib/toplistsBuild";

// The local (NO) leaderboard through the years, from screenshots (migrations 051, 052): who was #1
// when, who keeps showing up, and every screenshot with the players on it, linked to their pages.

export const metadata: Metadata = {
  title: `Leaderboard-historie - ${SITE_TITLE}`,
  description: "Det norske leaderboardet i Brawl Stars fra 2017 til i dag, fra skjermbilder.",
};

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.max(1, (Date.parse(to) - Date.parse(from)) / DAY);

function Name({ entry, links }: { entry: Pick<ShotEntry, "name" | "tag">; links: NameLinks }) {
  const href = linkOf(entry, links);
  return href ? <a href={href}>{entry.name}</a> : <span>{entry.name}</span>;
}

function Shot({ shot, index, links }: { shot: LeaderboardShot; index: number; links: NameLinks }) {
  const when = shownDate(shot.date, shot.label);
  return (
    <article className="lh-shot" id={`lh-${shot.id}`}>
      <span className="lh-node" aria-hidden />
      <header>
        <time dateTime={shot.date}>{when}</time>
        {shot.caption && <p>{shot.caption}</p>}
      </header>
      <div className="lh-shot-body">
        <a className="lh-shot-img" href={`#lh-box-${index}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded file or docs/images */}
          <img src={shot.image} alt={`Leaderboardet ${when}`} loading="lazy" />
        </a>
        {shot.entries.length > 0 && (
          <ol className="lh-entries">
            {shot.entries.map((e) => (
              <li key={`${e.rank}-${e.name}`} data-top={e.rank <= 3 ? e.rank : undefined}>
                <span className="lh-rank">{e.rank}</span>
                <span className="lh-who">
                  <Name entry={e} links={links} />
                  {e.club && <small>{e.club}</small>}
                </span>
                {e.trophies !== undefined && <span className="lh-trophies">🏆 {formatNumber(e.trophies)}</span>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </article>
  );
}

export default async function LeaderboardHistory() {
  const [shots, players, search, today] = await Promise.all([
    getLeaderboardShots(),
    getPlayerIndex(),
    getSearchIndex(),
    getToday(),
  ]);
  const links = buildNameLinks([
    ...players.map((p) => ({
      href: p.href,
      tag: p.tag,
      names: [p.name, p.inGameName, ...p.nicknames].filter((n): n is string => Boolean(n)),
    })),
    ...search.filter((e) => e.kind === "person").map((e) => ({ href: e.href, names: [e.name] })),
  ]);
  const throne = reigns(shots, links, today);
  const faces = regulars(shots, links).slice(0, 12);
  const start = throne[0]?.from ?? shots[0]?.date;
  const byYear = new Map<string, Array<{ shot: LeaderboardShot; index: number }>>();
  shots.forEach((shot, i) => {
    const y = shot.date.slice(0, 4);
    byYear.set(y, [...(byYear.get(y) ?? []), { shot, index: i + 1 }]);
  });

  return (
    <>
      <h2 id="Leaderboard-historie">Leaderboard-historie</h2>
      <p>
        Det norske leaderboardet i Brawl Stars gjennom årene, fra skjermbilder. {shots.length} skjermbilder fra{" "}
        {start ? start.slice(0, 4) : "2017"} til i dag. Har du et gammelt skjermbilde?{" "}
        <Link href="/wiki/skjermbilder/">Legg det til</Link>.
      </p>

      {throne.length > 0 && start && (
        <section className="lh-throne">
          <h3>Norges nr. 1 gjennom tidene</h3>
          <div className="lh-band" role="list">
            {throne.map((r) => {
              const label = (
                <>
                  <b>{shortName(r.name)}</b>
                  <small>
                    {r.from.slice(0, 4)}
                    {r.until.slice(0, 4) !== r.from.slice(0, 4) && `–${r.until.slice(0, 4)}`}
                  </small>
                </>
              );
              return (
                <div key={r.from} role="listitem" className="lh-reign" style={{ flexGrow: days(r.from, r.end) }}>
                  {r.href ? <a href={r.href}>{label}</a> : <span>{label}</span>}
                </div>
              );
            })}
          </div>
          <div className="lh-band-axis" aria-hidden>
            <span>{start.slice(0, 4)}</span>
            <span>i dag</span>
          </div>
          <ol className="lh-kings">
            {throne.map((r) => (
              <li key={r.from}>
                <span className="lh-crown" aria-hidden>
                  👑
                </span>
                <Name entry={r} links={links} />
                <span className="lh-muted">
                  {shownDate(r.from)}
                  {r.until !== r.from && ` – ${shownDate(r.until)}`}
                  {r.trophies !== null && ` · ${formatNumber(r.trophies)} trofeer`}
                </span>
              </li>
            ))}
          </ol>
          <p className="lh-muted">Etter skjermbildene vi har: en tronfølge med hull, til flere bilder kommer inn.</p>
        </section>
      )}

      {faces.length > 0 && (
        <section>
          <h3>Faste fjes</h3>
          <p className="lh-muted">Spillerne som er med på flest skjermbilder.</p>
          <ul className="lh-faces">
            {faces.map((f) => (
              <li key={f.href ?? f.name}>
                {f.href ? <a href={f.href}>{f.name}</a> : <span>{f.name}</span>}
                <span className="lh-muted">
                  {f.count} bilder · best nr. {f.best} · {f.years.join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="lh-story">
        <h3>Skjermbildene</h3>
        <nav className="lbt-years" aria-label="Hopp til år">
          {[...byYear.keys()].map((y) => (
            <a key={y} href={`#lh-year-${y}`}>
              {y}
            </a>
          ))}
        </nav>
        <div className="lh-line">
          {[...byYear].map(([year, list]) => (
            <div key={year} className="lh-year-group">
              <h4 className="lh-year" id={`lh-year-${year}`}>
                {year}
              </h4>
              {list.map(({ shot, index }) => (
                <Shot key={shot.id} shot={shot} index={index} links={links} />
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* Full size, with ‹ › through every screenshot (CSS :target, the same as on /wiki/). */}
      {shots.map((s, i) => {
        const n = i + 1;
        const when = shownDate(s.date, s.label);
        return (
          <div key={s.id} className="lbt-box" id={`lh-box-${n}`} role="dialog" aria-label={`Leaderboardet ${when}`}>
            <a className="lbt-backdrop" href={`#lh-${s.id}`} aria-label="Lukk" />
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element -- uploaded file or docs/images */}
              <img src={s.image} alt={`Leaderboardet ${when}`} loading="lazy" />
              <figcaption>
                <b>{when}</b>
                {s.caption && ` · ${s.caption}`}
                <span className="lbt-count">
                  {n} / {shots.length}
                </span>
              </figcaption>
            </figure>
            {n > 1 && (
              <a className="lbt-nav lbt-prev" href={`#lh-box-${n - 1}`} aria-label="Forrige">
                ‹
              </a>
            )}
            {n < shots.length && (
              <a className="lbt-nav lbt-next" href={`#lh-box-${n + 1}`} aria-label="Neste">
                ›
              </a>
            )}
            <a className="lbt-close" href={`#lh-${s.id}`} aria-label="Lukk">
              ×
            </a>
          </div>
        );
      })}
    </>
  );
}
