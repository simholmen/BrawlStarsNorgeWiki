"use client";

import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useViewer } from "@/lib/useViewer";
import { track } from "@/lib/analytics";
import type { LeaderboardRow, MyStats } from "@/lib/lobble";

const PERIODS = [
  { key: "dag", label: "I dag" },
  { key: "uke", label: "Denne uka" },
  { key: "maaned", label: "Denne måneden" },
] as const;

type Period = (typeof PERIODS)[number]["key"];

export default function Leaderboard() {
  const viewer = useViewer();
  const [period, setPeriod] = useState<Period>("dag");
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [error, setError] = useState(false);
  const [stats, setStats] = useState<MyStats | null>(null);
  const status = viewer.status;

  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    getBrowserClient()
      .rpc("lobble_leaderboard", { p_period: period })
      .then(({ data, error }) => {
        if (cancelled) return;
        setError(!!error);
        setRows((data as LeaderboardRow[]) ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [period, status]);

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
          <p className="lb-center lb-dim">Ingen på lista ennå{period === "dag" ? " i dag" : ""}. Bli den første!</p>
        )}
        {!error && rows && rows.length > 0 && (
          <table className="lb-table lb-board">
            <thead>
              <tr>
                <th>#</th>
                <th>Spiller</th>
                {period !== "dag" && <th>Dager</th>}
                <th>Poeng</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.place}-${r.name}-${i}`} data-me={r.is_me || undefined}>
                  <td>{r.place}</td>
                  <td className="lb-board-name">
                    <div>
                      {r.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element -- external Discord avatar
                        <img src={r.avatar_url} alt="" width={28} height={28} referrerPolicy="no-referrer" loading="lazy" />
                      ) : (
                        <span className="lb-avatar">{r.name.slice(0, 1).toUpperCase()}</span>
                      )}
                      <span>{r.name}</span>
                    </div>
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
            <p>Bare innloggede spillere kommer på topplista.</p>
            <a
              className="lb-button lb-button-discord"
              href="/logg-inn/?next=%2Flobble%2Ftopplister%2F"
              onClick={() => track("lobble_login_clicked", { from: "topplista" })}
            >
              Logg inn med Discord
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
