import type { Metadata } from "next";
import { getLeaderboardShots } from "@/lib/leaderboardShots";
import { SITE_TITLE } from "@/lib/slug";
import { DeleteShot, ShotUploader } from "./ShotUploader";

// Adding screenshots to the leaderboard timeline on /wiki/ (migration 051), and the ones already there.

export const metadata: Metadata = {
  title: `Skjermbilder av leaderboardet - ${SITE_TITLE}`,
  robots: { index: false },
};

function shownDate(date: string, label: string | null): string {
  if (label) return label;
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

export default async function LeaderboardShots() {
  const shots = await getLeaderboardShots();
  return (
    <>
      <h2 id="skjermbilder">Skjermbilder av leaderboardet</h2>
      <p>
        Bildene havner på <a href="/wiki/#lbt">tidslinja på forsiden</a>, sortert etter dato. Både stående og liggende
        skjermbilder går fint.
      </p>
      <ShotUploader />

      <h3>På tidslinja ({shots.length})</h3>
      {shots.length === 0 ? (
        <p>Ingen ennå.</p>
      ) : (
        <ul className="shot-list">
          {[...shots].reverse().map((s) => (
            <li key={s.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- uploaded file or docs/images */}
              <img src={s.image} alt="" loading="lazy" />
              <div>
                <b>{shownDate(s.date, s.label)}</b>
                {s.caption && <span>{s.caption}</span>}
                <DeleteShot id={s.id} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
