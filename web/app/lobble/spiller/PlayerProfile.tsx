"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useViewer } from "@/lib/useViewer";
import { MAX_PER_ROUND, ROUND_NAMES, anonId, scoreTone, type Profile, type RoundType, type Today } from "@/lib/lobble";
import LobbleLogin from "../LobbleLogin";
import { RoundResults } from "../Reveals";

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
        {!error && profile && <ProfileView key={profile.id ?? "me"} p={profile} />}
      </div>
    </div>
  );
}

function ProfileView({ p }: { p: Profile }) {
  // Shown name, updated in place after you change your own.
  const [name, setName] = useState(p.name);
  return (
    <>
      <div className="lb-profile-head">
        {p.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- external Discord avatar
          <img src={p.avatar_url} alt="" width={64} height={64} referrerPolicy="no-referrer" />
        ) : (
          <span className="lb-avatar">{name.slice(0, 1).toUpperCase()}</span>
        )}
        <div>
          <h1 className="lb-h1">{name}</h1>
          {p.is_me && <p className="lb-dim lb-small">Din profil. Andre ser den samme siden.</p>}
        </div>
      </div>
      {p.is_me && <NameEditor onSaved={setName} />}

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

          {p.wins && (
            <>
              <h2 className="lb-h2">Plasseringer</h2>
              <dl className="lb-stats">
                <Stat label="#1 dag" value={`🥇 ${p.wins.day}`} />
                <Stat label="#1 uke" value={p.wins.week} />
                <Stat label="#1 måned" value={p.wins.month} />
                <Stat label="Beste dag" value={p.best_place ? `${p.best_place}.` : "–"} />
              </dl>
              <p className="lb-dim lb-small">
                Ferdige dager, uker og måneder der {p.is_me ? "du" : p.name} var nummer 1 blant innloggede spillere.
              </p>
            </>
          )}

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
          <p className="lb-dim lb-small">Trykk på en dag for å se hva {p.is_me ? "du" : p.name} svarte.</p>
          <ol className="lb-history">
            {p.history.map((h) => (
              <HistoryDay key={h.date} day={h} profileId={p.is_me ? null : p.id} player={p.is_me ? undefined : p.name} />
            ))}
          </ol>
        </>
      )}
    </>
  );
}

// Your own profile: change the name others see (lobble_set_name, migration 041). Empty = back to
// the Discord name.
function NameEditor({ onSaved }: { onSaved: (name: string) => void }) {
  const [info, setInfo] = useState<{ name: string; discord_name: string; custom: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBrowserClient()
      .rpc("lobble_my_name")
      .then(({ data }) => setInfo((data as typeof info) ?? null));
  }, []);

  async function save(next: string) {
    setBusy(true);
    setError(null);
    const { data, error } = await getBrowserClient().rpc("lobble_set_name", { p_name: next });
    setBusy(false);
    if (error) return setError(error.message || "Fikk ikke lagret navnet.");
    const saved = data as string;
    setInfo((i) => (i ? { ...i, name: saved, custom: next.trim() !== "" } : i));
    onSaved(saved);
    setEditing(false);
  }

  if (!info) return null;
  if (!editing) {
    return (
      <p className="lb-small lb-name-line">
        {info.custom ? <>Discord-navn: {info.discord_name}. </> : null}
        <button
          type="button"
          className="lb-linkish"
          onClick={() => {
            setValue(info.custom ? info.name : "");
            setError(null);
            setEditing(true);
          }}
        >
          Endre navnet andre ser
        </button>
      </p>
    );
  }
  return (
    <form
      className="lb-guest-form lb-name-form"
      onSubmit={(e) => {
        e.preventDefault();
        save(value);
      }}
    >
      <label htmlFor="lb-profile-name">Navnet på profilen, topplista og i Discord:</label>
      <div>
        <input
          id="lb-profile-name"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={20}
          autoComplete="nickname"
          placeholder={info.discord_name}
          autoFocus
        />
        <button type="submit" className="lb-button" disabled={busy || (value.trim().length > 0 && value.trim().length < 2)}>
          {busy ? "Lagrer …" : "Lagre"}
        </button>
      </div>
      <p className="lb-small lb-dim">
        2–20 tegn. La feltet stå tomt for å bruke Discord-navnet ({info.discord_name}).{" "}
        <button type="button" className="lb-linkish" onClick={() => setEditing(false)} disabled={busy}>
          Avbryt
        </button>
      </p>
      {error && <p className="lb-error">{error}</p>}
    </form>
  );
}

type Day = Profile["history"][number];

// One day in "Siste resultater": the summary row, and when opened the rounds with what the player
// guessed (lobble_profile_play, migration 040), fetched the first time it's opened.
function HistoryDay({ day: h, profileId, player }: { day: Day; profileId: string | null; player?: string }) {
  const [open, setOpen] = useState(false);
  // undefined: not fetched yet; null: not found; "locked": today, and the viewer hasn't played it.
  const [play, setPlay] = useState<Today | null | "locked" | undefined>(undefined);
  const [error, setError] = useState(false);

  function toggle() {
    setOpen(!open);
    if (open || play !== undefined) return;
    setError(false);
    getBrowserClient()
      .rpc("lobble_profile_play", { p_id: profileId, p_date: h.date, p_anon: anonId() })
      .then(({ data, error }) => {
        if (error) {
          setError(true);
          return;
        }
        const d = data as (Today & { locked?: boolean }) | null;
        setPlay(d?.locked ? "locked" : (d ?? null));
      });
  }

  return (
    <li>
      <button type="button" className="lb-history-row" onClick={toggle} aria-expanded={open}>
        <span className="lb-history-day">
          <strong>#{h.number}</strong>
          <span className="lb-dim">{shortDate(h.date)}</span>
        </span>
        <span className="lb-pips" aria-label={h.rounds.map((r) => `${ROUND_NAMES[r.type]}: ${r.score}`).join(", ")}>
          {h.rounds.map((r, i) => (
            <span key={i} className="lb-pip" data-tone={scoreTone(r.score)} title={`${ROUND_NAMES[r.type]}: ${r.score} p`} />
          ))}
        </span>
        {h.place != null && (
          <span className="lb-history-place" title={h.players ? `${h.place}. plass av ${h.players}` : undefined}>
            {h.place === 1 ? "🥇" : `${h.place}.`}
          </span>
        )}
        <strong className="lb-history-total">{h.total}</strong>
      </button>
      {open && (
        <div className="lb-history-detail">
          {error && <p className="lb-error">Fikk ikke hentet svarene.</p>}
          {!error && play === undefined && <p className="lb-center lb-dim">Laster …</p>}
          {!error && play === null && <p className="lb-center lb-dim">Fant ikke svarene for denne dagen.</p>}
          {!error && play === "locked" && (
            <p className="lb-center">
              Spill dagens Lobble først, så ser du svarene. <Link href="/lobble/">Spill nå</Link>
            </p>
          )}
          {!error && play && play !== "locked" && <RoundResults rounds={play.rounds ?? []} player={player} />}
        </div>
      )}
    </li>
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
