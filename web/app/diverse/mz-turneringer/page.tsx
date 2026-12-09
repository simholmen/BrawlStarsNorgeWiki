import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { renderInline } from "@/lib/markdown";
import { getMzStats, type MzPlayerStats } from "@/lib/mzStats";
import { formatDate, MZ_TOURNAMENTS, playerHrefOf, titleCounts, type MzTournament } from "@/lib/mzTournaments";
import { SITE_TITLE } from "@/lib/slug";
import { formatNumber } from "@/lib/toplistsBuild";
import { Toc } from "@/components/Infobox";

// MZ Turneringer: every Midnight Zephyr tournament (lib/mzTournaments.ts, by hand) and the match
// stats from Challonge (lib/mzStats.ts). Names link to the player's page when they're on the site.

export const metadata: Metadata = { title: `MZ Turneringer - ${SITE_TITLE}` };

const SHOWN = 10;
/** Winrate and clutch lists: fewer matches than this says too little. */
const MIN_MATCHES = 5;

const percent = (n: number) => `${(n * 100).toFixed(1).replace(".", ",")} %`;
const decimal = (n: number) => n.toFixed(2).replace(".", ",");

function Player({ name }: { name: string }) {
  const href = playerHrefOf(name);
  return href ? <a href={href}>{name}</a> : <span>{name}</span>;
}

function Players({ names }: { names: string[] }) {
  return names.map((n, i) => (
    <Fragment key={n}>
      {i > 0 && (i === names.length - 1 ? " og " : ", ")}
      <Player name={n} />
    </Fragment>
  ));
}

/** Places with ties: equal values share a place. */
function places<T>(rows: T[], value: (r: T) => number): number[] {
  return rows.map((r, i) => (i > 0 && value(rows[i - 1]) === value(r) ? -1 : i + 1)).reduce<number[]>((acc, p, i) => {
    acc.push(p === -1 ? acc[i - 1] : p);
    return acc;
  }, []);
}

function StatCard({
  title,
  info,
  rows,
  value,
  shown,
  sub,
}: {
  title: string;
  info?: string;
  rows: MzPlayerStats[];
  value: (p: MzPlayerStats) => number;
  shown: (p: MzPlayerStats) => string;
  sub?: (p: MzPlayerStats) => string;
}) {
  const top = rows.slice(0, SHOWN);
  const place = places(top, value);
  return (
    <section className="bt-card mz-card">
      <h3>{title}</h3>
      {info && <p className="mz-card-info">{info}</p>}
      <ol>
        {top.map((p, i) => (
          <li key={p.player_id}>
            <span>
              <span className="mz-place">{place[i]}.</span> <Player name={p.display_name} />
            </span>
            <span>
              <b>{shown(p)}</b>
              {sub && <span className="mz-card-sub"> {sub(p)}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Podium({ t }: { t: MzTournament }) {
  const rows: Array<[place: number, names: string[] | undefined]> = [
    [1, t.winners],
    [2, t.second],
    [3, t.third],
  ];
  return (
    <ul className="mz-podium">
      {rows.map(([place, names]) =>
        names?.length ? (
          <li key={place}>
            <span className={`toplist-medal-${place}`}>{place}</span>
            <Players names={names} />
          </li>
        ) : null,
      )}
    </ul>
  );
}

function facts(t: MzTournament): string {
  return [
    t.format,
    `${t.participants} deltakere`,
    t.reserves !== null && `${t.reserves} reserver`,
    t.prize !== null && `premiepott ${formatNumber(t.prize)} kr`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export default async function MzTurneringer() {
  const stats = await getMzStats();
  const titles = titleCounts();
  const champions = titles.filter((t) => t.titles > 0);
  const championPlaces = places(champions, (t) => t.titles * 100 + t.finals);
  const first = MZ_TOURNAMENTS[0];
  const latest = MZ_TOURNAMENTS[MZ_TOURNAMENTS.length - 1];
  const biggest = MZ_TOURNAMENTS.reduce((a, b) => (b.participants > a.participants ? b : a));
  const prizes = MZ_TOURNAMENTS.reduce((sum, t) => sum + (t.prize ?? 0), 0);
  const most = champions.filter((c) => c.titles === champions[0].titles);

  const players = stats.players;
  const enough = players.filter((p) => p.matches_played >= MIN_MATCHES);
  const by = (list: MzPlayerStats[], f: (p: MzPlayerStats) => number, low = false) =>
    [...list].sort((a, b) => (low ? f(a) - f(b) : f(b) - f(a)) || b.matches_played - a.matches_played);

  return (
    <>
      <div className="infobox">
        <div className="infobox-title">Midnight Zephyr turneringer</div>
        {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
        <img src="/images/klubber/klubb_profilbilde/midnight_zephyr.jpg" alt="Midnight Zephyr" />
        <table>
          <tbody>
            <tr>
              <th>Turneringer</th>
              <td>{MZ_TOURNAMENTS.length}</td>
            </tr>
            <tr>
              <th>Første</th>
              <td>{formatDate(first.date)}</td>
            </tr>
            <tr>
              <th>Siste</th>
              <td>
                <a href={`#mz-${latest.number}`}>#{latest.number}</a>, {formatDate(latest.date)}
              </td>
            </tr>
            <tr>
              <th>Flest titler</th>
              <td>
                <Players names={most.map((c) => c.name)} /> ({most[0].titles})
              </td>
            </tr>
            <tr>
              <th>Flest deltakere</th>
              <td>
                {biggest.participants} (<a href={`#mz-${biggest.number}`}>#{biggest.number}</a>)
              </td>
            </tr>
            <tr>
              <th>Spillere i 3v3</th>
              <td>{players.length}</td>
            </tr>
            <tr>
              <th>Premiepotter</th>
              <td>{formatNumber(prizes)} kr til sammen</td>
            </tr>
          </tbody>
        </table>
      </div>

      <Toc
        items={[
          ["#om", "1. MZ Turneringer"],
          ["#turneringene", "2. Alle turneringene"],
          ["#titler", "3. Flest titler"],
          ["#statistikk", "4. Statistikk"],
          ["#rivaler", "5. Rivaler"],
          ["#historie", "6. Historie"],
        ]}
      />

      <h2 id="om">MZ Turneringer</h2>
      <p>
        Midnight Zephyr-turneringene er en serie turneringer som <Link href="/klubber/midnight-zephyr/">Midnight Zephyr</Link>{" "}
        har arrangert siden {first.date.slice(0, 4)}, for å samle det norske Brawl Stars-miljøet og la spillerne konkurrere
        om premier. De fleste er 3v3: alle påmeldte deles i tre grupper etter hvor gode de er, og hvert lag får én spiller
        fra hver gruppe. Vinnerne får en egen badge på spillersiden sin.
      </p>

      <h2 id="turneringene">Alle turneringene</h2>
      <div className="mz-overview">
        <table className="mz-list">
          <thead>
            <tr>
              <th>Turnering</th>
              <th>Deltakere</th>
              <th>Vinnere</th>
              <th>2. plass</th>
            </tr>
          </thead>
          <tbody>
            {MZ_TOURNAMENTS.map((t) => (
              <tr key={t.number}>
                <td className="mz-when">
                  <a href={`#mz-${t.number}`}>#{t.number}</a>
                  {t.format === "1v1" && <span className="mz-chip">1v1</span>}
                  <div className="mz-muted">{formatDate(t.date)}</div>
                </td>
                <td className="mz-count">
                  {t.participants}
                  {t.reserves !== null && <div className="mz-muted">+{t.reserves} reserver</div>}
                </td>
                <td className="mz-team mz-team-1">
                  <Players names={t.winners} />
                </td>
                <td className="mz-team">
                  <Players names={t.second} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="titler">Flest titler</h2>
      <p>Hvem som har vunnet flest turneringer. Finaler er seire og andreplasser til sammen.</p>
      <div className="table-container">
        <table className="type2 mz-table mz-compact">
          <thead>
            <tr>
              <th>#</th>
              <th>Spiller</th>
              <th>Titler</th>
              <th>Finaler</th>
            </tr>
          </thead>
          <tbody>
            {champions.map((c, i) => (
              <tr key={c.name}>
                <td>{championPlaces[i]}</td>
                <td>
                  <Player name={c.name} />
                </td>
                <td>{c.titles}</td>
                <td>{c.finals}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="statistikk">Statistikk</h2>
      <p>
        Fra kampene på Challonge: {stats.tournaments} 3v3-turneringer, {formatNumber(stats.matches)} kamper og{" "}
        {formatNumber(stats.rounds)} runder. 1v1-turneringen er ikke med. Lister med winrate og clutch krever minst{" "}
        {MIN_MATCHES} kamper.
      </p>
      <div className="mz-cards">
        <StatCard
          title="Flest kamper vunnet"
          rows={by(players, (p) => p.match_wins)}
          value={(p) => p.match_wins}
          shown={(p) => String(p.match_wins)}
          sub={(p) => `av ${p.matches_played}`}
        />
        <StatCard
          title="Beste winrate"
          rows={by(enough, (p) => p.match_winrate)}
          value={(p) => p.match_winrate}
          shown={(p) => percent(p.match_winrate)}
          sub={(p) => `${p.match_wins}–${p.match_losses}`}
        />
        <StatCard
          title="Flest turneringer"
          rows={by(players, (p) => p.tournaments_played)}
          value={(p) => p.tournaments_played}
          shown={(p) => String(p.tournaments_played)}
        />
        <StatCard
          title="Clutch"
          info="Runder vunnet minus runder tapt, per kamp."
          rows={by(enough, (p) => p.clutch_factor)}
          value={(p) => p.clutch_factor}
          shown={(p) => decimal(p.clutch_factor)}
          sub={(p) => `${p.round_wins}–${p.round_losses}`}
        />
        <StatCard
          title="Toppdreper"
          info="Seire mot spillere blant de 10 med flest kamper vunnet."
          rows={by(players, (p) => p.boss_slayer_wins).filter((p) => p.boss_slayer_wins > 0)}
          value={(p) => p.boss_slayer_wins}
          shown={(p) => String(p.boss_slayer_wins)}
        />
        <StatCard
          title="Underdog"
          info="Seire mot lag med flere kamper vunnet i snitt."
          rows={by(players, (p) => p.underdog_wins).filter((p) => p.underdog_wins > 0)}
          value={(p) => p.underdog_wins}
          shown={(p) => String(p.underdog_wins)}
        />
        <StatCard
          title="Flest runder spilt"
          rows={by(players, (p) => p.rounds_played)}
          value={(p) => p.rounds_played}
          shown={(p) => String(p.rounds_played)}
        />
        <StatCard
          title="Dårligst winrate"
          rows={by(enough, (p) => p.match_winrate, true)}
          value={(p) => p.match_winrate}
          shown={(p) => percent(p.match_winrate)}
          sub={(p) => `${p.match_wins}–${p.match_losses}`}
        />
      </div>

      <h2 id="rivaler">Rivaler</h2>
      <p>Spillerne som har møtt hverandre flest ganger, på tvers av turneringene.</p>
      <div className="table-container">
        <table className="type2 mz-table mz-compact mz-rivals">
          <thead>
            <tr>
              <th>Spiller</th>
              <th>Seire</th>
              <th>Seire</th>
              <th>Spiller</th>
              <th>Møtt</th>
            </tr>
          </thead>
          <tbody>
            {stats.rivalries.slice(0, 12).map((r) => (
              <tr key={`${r.player1_name}-${r.player2_name}`}>
                <td className={r.player1_wins > r.player2_wins ? "mz-ahead" : undefined}>
                  <Player name={r.player1_name} />
                </td>
                <td>{r.player1_wins}</td>
                <td>{r.player2_wins}</td>
                <td className={r.player2_wins > r.player1_wins ? "mz-ahead" : undefined}>
                  <Player name={r.player2_name} />
                </td>
                <td>{r.total_matches}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 id="historie">Historie</h2>
      {MZ_TOURNAMENTS.map((t) => (
        <section key={t.number} className="mz-history">
          <h3 id={`mz-${t.number}`}>
            MZ Turnering #{t.number} <span className="mz-date">{formatDate(t.date)}</span>
          </h3>
          <p className="mz-facts">{facts(t)}</p>
          <Podium t={t} />
          {t.notes?.map((n) => (
            <p key={n} dangerouslySetInnerHTML={{ __html: renderInline(n) }} />
          ))}
          <details className="mz-bracket">
            <summary>Vis bracket</summary>
            <iframe
              src={`https://challonge.com/${t.challonge}/module`}
              title={`Bracket for MZ Turnering #${t.number}`}
              width="100%"
              height="500"
              loading="lazy"
            />
          </details>
        </section>
      ))}
      <p className="mz-muted">Statistikken er hentet fra Challonge {formatDate(stats.generatedAt.slice(0, 10))}.</p>
    </>
  );
}
