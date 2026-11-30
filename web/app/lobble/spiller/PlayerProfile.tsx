"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useViewer } from "@/lib/useViewer";
import { MAX_PER_ROUND, ROUND_NAMES, scoreTone, type Profile, type RoundType } from "@/lib/lobble";
import LobbleLogin from "../LobbleLogin";

const ROUND_ORDER: RoundType[] = ["best", "closest", "brawler"];

export default function PlayerProfile() {
  const id = useSearchParams().get("id");
  const viewer = useViewer();
  const status = viewer.status;
  // What was fetched, and for which id ("" = your own). Your own profile when logged out: nothing to fetch.
  const key = id ?? "";
  const [result, setResult] = useState<{ key: string; profile: Profile | null; error: boolean } | null>(null);
  const skip = status === "loading" || (!id && status === "out");

  useEffect(() => {
    if (skip) return;
    let cancelled = false;
    getBrowserClient()
      .rpc("lobble_profile", { p_id: id ?? null })
      .then(({ data, error }) => {
        if (!cancelled) setResult({ key, profile: (data as Profile | null) ?? null, error: !!error });
      });
    return () => {
      cancelled = true;
    };
  }, [id, key, skip]);

  // undefined: loading; null: not found (or not logged in, for your own profile).
  const profile: Profile | null | undefined =
    !id && status === "out" ? null : result?.key === key && !skip ? result.profile : undefined;
  const error = !!result?.error && result.key === key;

  return (
    <div className="lb-stage">
      <div className="lb-card">
        {error && <p className="lb-error">Fikk ikke hentet profilen.</p>}
        {!error && profile === undefined && <p className="lb-center lb-dim">Laster …</p>}
        {!error && profile === null && !id && (
          <div className="lb-cta lb-center">
            <h1 className="lb-h1">Din profil</h1>
            <p>Logg inn med Discord for å se statistikken din og resultatene dine.</p>
            <LobbleLogin from="profil" />
          </div>
        )}
        {!error && profile === null && id && (
          <div className="lb-center">
            <h1 className="lb-h1">Fant ikke spilleren</h1>
            <p className="lb-dim">Bare innloggede spillere som har fullført en Lobble har en profil.</p>
            <Link href="/lobble/topplister/" className="lb-button">
              Til topplista
            </Link>
          </div>
        )}
        {!error && profile && <ProfileView p={profile} />}
      </div>
    </div>
  );
}

function ProfileView({ p }: { p: Profile }) {
  return (
    <>
      <div className="lb-profile-head">
        {p.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- external Discord avatar
          <img src={p.avatar_url} alt="" width={64} height={64} referrerPolicy="no-referrer" />
        ) : (
          <span className="lb-avatar">{p.name.slice(0, 1).toUpperCase()}</span>
        )}
        <div>
          <h1 className="lb-h1">{p.name}</h1>
          {p.is_me && <p className="lb-dim lb-small">Din profil. Andre ser den samme siden.</p>}
        </div>
      </div>

      {p.played === 0 ? (
        <p className="lb-center lb-dim">
          Ingen fullførte Lobbler ennå. <Link href="/lobble/">Spill dagens</Link>!
        </p>
      ) : (
        <>
          <dl className="lb-stats lb-stats-6">
            <Stat label="Streak" value={`🔥 ${p.streak}`} />
            <Stat label="Beste streak" value={p.best_streak} />
            <Stat label="Spilt" value={p.played} />
            <Stat label="Snitt" value={p.average ?? "–"} />
            <Stat label="Beste" value={p.best ?? "–"} />
            <Stat label="Totalt" value={p.total_points} />
          </dl>

          <h2 className="lb-h2">Snitt per runde</h2>
          <ul className="lb-round-avgs">
            {ROUND_ORDER.filter((t) => p.round_averages[t] != null).map((t) => {
              const avg = p.round_averages[t]!;
              return (
                <li key={t}>
                  <span>{ROUND_NAMES[t]}</span>
                  <span className="lb-round-avg-bar" aria-hidden>
                    <span data-tone={scoreTone(avg)} style={{ width: `${(avg / MAX_PER_ROUND) * 100}%` }} />
                  </span>
                  <strong>{avg}</strong>
                </li>
              );
            })}
          </ul>

          <h2 className="lb-h2">Siste resultater</h2>
          <ol className="lb-history">
            {p.history.map((h) => (
              <li key={h.date}>
                <span className="lb-history-day">
                  <strong>#{h.number}</strong>
                  <span className="lb-dim">{shortDate(h.date)}</span>
                </span>
                <span className="lb-pips" aria-label={h.rounds.map((r) => `${ROUND_NAMES[r.type]}: ${r.score}`).join(", ")}>
                  {h.rounds.map((r, i) => (
                    <span key={i} className="lb-pip" data-tone={scoreTone(r.score)} title={`${ROUND_NAMES[r.type]}: ${r.score} p`} />
                  ))}
                </span>
                <strong className="lb-history-total">{h.total}</strong>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("nb-NO", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T12:00:00Z`),
  );
}
