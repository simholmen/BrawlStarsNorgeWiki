"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useViewer } from "@/lib/useViewer";
import { anonId, profileHref, type LeaderboardRow, type MyStats } from "@/lib/lobble";
import LobbleLogin from "../LobbleLogin";

const PERIODS = [
  { key: "dag", label: "I dag" },
  { key: "uke", label: "Denne uka" },
  { key: "maaned", label: "Denne måneden" },
  { key: "seire", label: "Flest #1" },
] as const;

type Period = (typeof PERIODS)[number]["key"];

export default function Leaderboard() {
  const viewer = useViewer();
  const [period, setPeriod] = useState<Period>("dag");
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [error, setError] = useState(false);
  const [stats, setStats] = useState<MyStats | null>(null);
  const status = viewer.status;
  const signedIn = status === "in";

  // Fetched straight away, not after the login check (that waterfall made this the slowest page,
  // LCP ~2.4 s in PostHog). The anon id is always sent: the database only uses it for guests
  // (auth.uid() is null), and a logged-in player's session marks "deg" on its own. Fetched again
  // once someone turns out to be logged in, so "deg" is marked.
  useEffect(() => {
    let cancelled = false;
    // "Flest #1": finished days won, all time (migration 039), in the same row shape.
    const client = getBrowserClient();
    const request =
      period === "seire"
        ? client.rpc("lobble_win_leaderboard")
        : client.rpc("lobble_leaderboard", { p_period: period, p_anon: anonId() });
    request.then(({ data, error }) => {
        if (cancelled) return;
        setError(!!error);
        setRows((data as LeaderboardRow[]) ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [period, signedIn]);

  useEffect(() => {
    if (status !== "in") return;
    getBrowserClient()
      .rpc("lobble_my_stats")
      .then(({ data }) => setStats((data as MyStats) ?? null));
  }, [status]);

  return (
    <div className="lb-stage">
      <div className="lb-card">
        <h1 className="lb-h1 lb-center">Topplista</h1>

        {status === "in" && stats && stats.played > 0 && (
          <dl className="lb-stats">
            <div>
              <dt>Streak</dt>
              <dd>🔥 {stats.streak}</dd>
            </div>
            <div>
              <dt>Beste streak</dt>
              <dd>{stats.best_streak}</dd>
            </div>
            <div>
              <dt>Spilt</dt>
              <dd>{stats.played}</dd>
            </div>
            <div>
              <dt>Snitt</dt>
              <dd>{stats.average ?? "–"}</dd>
            </div>
          </dl>
        )}
        {status === "in" && (
          <p className="lb-profile-link">
            <Link href={profileHref(null)}>Se profilen og resultatene dine →</Link>
          </p>
        )}

        <div className="lb-tabs" role="tablist">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="tab"
              aria-selected={period === p.key}
              onClick={() => {
                setRows(null);
                setPeriod(p.key);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {error && <p className="lb-error">Fikk ikke hentet topplista.</p>}
        {!error && rows === null && <p className="lb-center lb-dim">Laster …</p>}
        {!error && rows?.length === 0 && (
          <p className="lb-center lb-dim">
            {period === "seire"
              ? "Ingen har vunnet en hel dag ennå."
              : `Ingen på lista ennå${period === "dag" ? " i dag" : ""}. Bli den første!`}
          </p>
        )}
        {!error && period === "seire" && (
          <p className="lb-center lb-dim lb-small">
            Antall ferdige dager som nummer 1 på dagslista, blant innloggede spillere.
          </p>
        )}
        {!error && rows && rows.length > 0 && (
          <table className="lb-table lb-board">
            <thead>
              <tr>
                <th>#</th>
                <th>Spiller</th>
                {period !== "dag" && <th>{period === "seire" ? "Spilt" : "Dager"}</th>}
                <th>{period === "seire" ? "#1" : "Poeng"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.place}-${r.name}-${i}`} data-me={r.is_me || undefined}>
                  <td>{r.place}</td>
                  <td className="lb-board-name">
                    <NameCell row={r}>
                      {r.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- external Discord avatar
                        <img src={r.avatar_url} alt="" width={28} height={28} referrerPolicy="no-referrer" loading="lazy" />
                      ) : (
                        <span className="lb-avatar">{r.name.slice(0, 1).toUpperCase()}</span>
                      )}
                      <span>{r.name}</span>
                      {r.is_guest && <span className="lb-guest-tag">gjest</span>}
                    </NameCell>
                  </td>
                  {period !== "dag" && <td>{r.plays}</td>}
                  <td>
                    <strong>{r.total}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {status === "out" && (
          <div className="lb-cta lb-center">
            <p>
              {period === "dag"
                ? "Gjester kan skrive inn et navn etter at de har spilt, men bare innloggede får streak og kommer på ukes- og månedslista."
                : period === "seire"
                  ? "Bare innloggede spillere kan vinne dager."
                  : "Bare innloggede spillere kommer på ukes- og månedslista."}
            </p>
            <LobbleLogin from="topplista" />
          </div>
        )}
      </div>
    </div>
  );
}

// The player's name and picture, as a link to their profile when they have one (a Discord id).
function NameCell({ row, children }: { row: LeaderboardRow; children: ReactNode }) {
  return row.profile_id ? <Link href={profileHref(row.profile_id)}>{children}</Link> : <div>{children}</div>;
}
