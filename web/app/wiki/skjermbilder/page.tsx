import type { Metadata } from "next";
import Link from "next/link";
import { shownDate } from "@/lib/leaderboardHistory";
import { getLeaderboardShots } from "@/lib/leaderboardShots";
import { SITE_TITLE } from "@/lib/slug";
import { DeleteShot, EditShot, ShotUploader } from "./ShotUploader";

// Adding screenshots to the leaderboard timeline on /wiki/ (migration 051), and the ones already there.

export const metadata: Metadata = {
  title: `Skjermbilder av leaderboardet - ${SITE_TITLE}`,
  robots: { index: false },
};

export default async function LeaderboardShots() {
  const shots = await getLeaderboardShots();
  return (
    <>
      <h2 id="skjermbilder">Skjermbilder av leaderboardet</h2>
      <p>
        Bildene havner på <Link href="/topplister/historie/">Leaderboard-historien</Link> og{" "}
        <a href="/wiki/#lbt">tidslinja på forsiden</a>, sortert etter dato. Både stående og liggende skjermbilder går
        fint.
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
                <span className="shot-note">
                  {s.entries.length ? `${s.entries.length} spillere, nr. 1: ${s.entries[0].name}` : "Ingen spillere skrevet inn"}
                </span>
                <span>
                  <EditShot id={s.id} date={s.date} label={s.label} caption={s.caption} entries={s.entries} />{" "}
                  <DeleteShot id={s.id} />
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
