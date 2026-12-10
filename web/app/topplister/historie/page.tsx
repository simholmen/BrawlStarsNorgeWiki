import type { Metadata } from "next";
import Link from "next/link";
import { shownDate } from "@/lib/leaderboardHistory";
import { getLeaderboardShots, type LeaderboardShot } from "@/lib/leaderboardShots";
import { SITE_TITLE } from "@/lib/slug";

// The local (NO) leaderboard through the years: every screenshot (migration 051) on a vertical
// timeline, oldest first. The players typed in from each one (migration 052) are stored but not
// shown yet.

export const metadata: Metadata = {
  title: `Leaderboard-historie - ${SITE_TITLE}`,
  description: "Det norske leaderboardet i Brawl Stars fra 2017 til i dag, i skjermbilder.",
};

function Shot({ shot, index }: { shot: LeaderboardShot; index: number }) {
  const when = shownDate(shot.date, shot.label);
  return (
    <article className="lh-shot" id={`lh-${shot.id}`}>
      <span className="lh-node" aria-hidden />
      <header>
        <time dateTime={shot.date}>{when}</time>
        {shot.caption && <p>{shot.caption}</p>}
      </header>
      <a className="lh-shot-img" href={`#lh-box-${index}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- uploaded file or docs/images */}
        <img src={shot.image} alt={`Leaderboardet ${when}`} loading="lazy" />
      </a>
    </article>
  );
}

export default async function LeaderboardHistory() {
  const shots = await getLeaderboardShots();
  const byYear = new Map<string, Array<{ shot: LeaderboardShot; index: number }>>();
  shots.forEach((shot, i) => {
    const y = shot.date.slice(0, 4);
    byYear.set(y, [...(byYear.get(y) ?? []), { shot, index: i + 1 }]);
  });

  return (
    <>
      <h2 id="Leaderboard-historie">Leaderboard-historie</h2>
      <p>
        Det norske leaderboardet i Brawl Stars gjennom årene, i skjermbilder. Trykk på et bilde for å se det i full
        størrelse. Har du et gammelt skjermbilde? <Link href="/wiki/skjermbilder/">Legg det til</Link>.
      </p>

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
            <h3 className="lh-year" id={`lh-year-${year}`}>
              {year}
            </h3>
            {list.map(({ shot, index }) => (
              <Shot key={shot.id} shot={shot} index={index} />
            ))}
          </div>
        ))}
      </div>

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
