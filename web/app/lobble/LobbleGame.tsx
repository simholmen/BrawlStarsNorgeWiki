"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useViewer } from "@/lib/useViewer";
import { track } from "@/lib/analytics";
import {
  MAX_PER_ROUND,
  ROUND_NAMES,
  anonId,
  formatCountdown,
  isTestMode,
  playerId,
  localHistory,
  rememberFinished,
  scoreTone,
  secondsToNextPuzzle,
  shareText,
  streakFrom,
  type MyStats,
  type RoundView,
  type Today,
} from "@/lib/lobble";
import { BestRound, BrawlerRound, ClosestRound } from "./Rounds";
import { Reveal } from "./Reveals";
import LobbleLogin from "./LobbleLogin";
import { SEASON_EMOJI, SEASON_ICON, seasonGreeting } from "@/lib/lobbleSeason";
import { useSeason } from "./useSeason";

// Today's Lobble, start to finish. Everything goes through the database functions in migration
// 026 (lobble_today / lobble_open_round / lobble_guess / lobble_claim): the browser never sees an
// answer before the round is over, and the clock is the database's. Anonymous players are known
// by the lobble_anon cookie; after logging in, their play is claimed for the leaderboard.

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "none" }
  | { kind: "claimed" }
  | { kind: "intro" }
  | { kind: "round"; view: RoundView; receivedAt: number }
  | { kind: "reveal"; view: RoundView }
  | { kind: "summary" };

function errorText(e: unknown): string {
  const msg = (e as { message?: string })?.message;
  return msg && !/fetch|network/i.test(msg) ? msg : "Fikk ikke kontakt med serveren. Prøv igjen.";
}

export default function LobbleGame() {
  const viewer = useViewer();
  const [today, setToday] = useState<Today | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [roundError, setRoundError] = useState<string | null>(null);
  const anon = useRef<string>("");
  // Test mode (localhost or ?test): a separate, flagged play that counts nowhere (migration 036).
  const [test, setTest] = useState(false);
  const inFlight = useRef(false);

  const db = getBrowserClient;

  /** Open round i (starting its clock the first time). */
  const openRound = useCallback(async (t: Today, i: number) => {
    setBusy(true);
    setRoundError(null);
    const { data, error } = await db().rpc("lobble_open_round", { p_date: t.date, p_round: i, p_anon: anon.current });
    setBusy(false);
    if (error) return setPhase({ kind: "error", message: errorText(error) });
    const view = data as RoundView;
    if (i === 0 && view.status === "open") {
      // Days played before today in this browser: a count, not an id, so it stays cookieless.
      const days = Object.keys(localHistory()).filter((d) => d !== t.date).length;
      if (!isTestMode()) track("lobble_started", { number: t.number, days_played_before: days });
    }
    setToday((prev) => (prev ? { ...prev, rounds: prev.rounds?.map((r, j) => (j === i ? view : r)) } : prev));
    setPhase(view.status === "done" ? { kind: "reveal", view } : { kind: "round", view, receivedAt: performance.now() });
  }, [db]);

  // Load today's state once we know whether someone is logged in (and again if that changes).
  const status = viewer.status;
  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    (async () => {
      const testing = isTestMode();
      setTest(testing);
      anon.current = playerId();
      if (status === "in" && !testing) {
        // Today's anonymous play from this browser becomes theirs, unless they already have one.
        await db().rpc("lobble_claim", { p_anon: anon.current });
      }
      const { data, error } = await db().rpc("lobble_today", { p_anon: anon.current });
      if (cancelled) return;
      if (error) return setPhase({ kind: "error", message: errorText(error) });
      const t = data as Today | null;
      setToday(t);
      if (!t) return setPhase({ kind: "none" });
      if (t.claimed) return setPhase({ kind: "claimed" });
      const rounds = t.rounds ?? [];
      if (t.total != null) {
        if (!testing) rememberFinished(t.date, t.total);
        return setPhase({ kind: "summary" });
      }
      const open = rounds.findIndex((r) => r.status === "open");
      if (open >= 0) return openRound(t, open); // a running clock: straight back in
      setPhase({ kind: "intro" });
    })();
    return () => {
      cancelled = true;
    };
  }, [status, db, openRound]);

  const nextRound = useCallback(() => {
    if (!today) return;
    const i = (today.rounds ?? []).findIndex((r) => r.status !== "done");
    if (i < 0) setPhase({ kind: "summary" });
    else openRound(today, i);
  }, [today, openRound]);

  const guess = useCallback(
    async (g: string | null) => {
      if (phase.kind !== "round" || !today || inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setRoundError(null);
      const { data, error } = await db().rpc("lobble_guess", {
        p_date: today.date,
        p_round: phase.view.index,
        p_guess: g,
        p_anon: anon.current,
      });
      inFlight.current = false;
      setBusy(false);
      if (error) {
        setRoundError(errorText(error));
        return;
      }
      const view = data as RoundView;
      const total = view.total ?? null;
      setToday((prev) =>
        prev ? { ...prev, total, rounds: prev.rounds?.map((r) => (r.index === view.index ? view : r)) } : prev,
      );
      if (view.status === "done") {
        if (total != null && !test) {
          rememberFinished(today.date, total);
          const days = Object.keys(localHistory());
          track("lobble_finished", {
            number: today.number,
            total,
            logged_in: status === "in",
            days_played: days.length,
            streak: streakFrom(days, today.date),
          });
        }
        setPhase({ kind: "reveal", view });
      } else {
        setPhase({ kind: "round", view, receivedAt: performance.now() });
      }
    },
    [phase, today, db, status, test],
  );

  return (
    <div className="lb-stage">
      {test && (
        <p className="lb-card lb-center lb-small">
          Testmodus: dette spillet teller ikke (ingen toppliste, statistikk eller Discord). Ny fane = nytt spill.
        </p>
      )}
      {phase.kind === "loading" && <div className="lb-card lb-center">Laster dagens Lobble …</div>}
      {phase.kind === "error" && (
        <div className="lb-card lb-center">
          <p className="lb-error">{phase.message}</p>
          <button type="button" className="lb-button" onClick={() => location.reload()}>
            Last inn på nytt
          </button>
        </div>
      )}
      {phase.kind === "none" && (
        <div className="lb-card lb-center">
          <h1 className="lb-h1">Ingen Lobble i dag ennå</h1>
          <p>Dagens puslespill er ikke klart. Prøv igjen litt senere.</p>
        </div>
      )}
      {phase.kind === "claimed" && (
        <div className="lb-card lb-center">
          <h1 className="lb-h1">Lobble #{today?.number}</h1>
          <p>Dagens Lobble er allerede spilt i denne nettleseren, med en innlogget konto.</p>
          <LobbleLogin className="lb-button" from="allerede-spilt">
            Logg inn for å se resultatet
          </LobbleLogin>
        </div>
      )}
      {phase.kind === "intro" && today && <Intro today={today} onStart={nextRound} busy={busy} loggedIn={status === "in" && !test} />}
      {phase.kind === "round" && today && (
        <div className="lb-card" key={`${phase.view.index}-${phase.receivedAt}`}>
          <RoundHeader today={today} index={phase.view.index} />
          {phase.view.type === "best" && (
            <BestRound view={phase.view} receivedAt={phase.receivedAt} busy={busy} error={roundError} onGuess={guess} />
          )}
          {phase.view.type === "closest" && (
            <ClosestRound view={phase.view} receivedAt={phase.receivedAt} busy={busy} error={roundError} onGuess={guess} />
          )}
          {phase.view.type === "brawler" && (
            <BrawlerRound view={phase.view} receivedAt={phase.receivedAt} busy={busy} error={roundError} onGuess={guess} />
          )}
        </div>
      )}
      {phase.kind === "reveal" && today && (
        <div className="lb-card">
          <RoundHeader today={today} index={phase.view.index} />
          <Reveal view={phase.view} />
          <button type="button" className="lb-button" onClick={nextRound} disabled={busy} autoFocus>
            {(today.rounds ?? []).every((r) => r.status === "done") ? "Se resultatet" : "Neste runde"}
          </button>
        </div>
      )}
      {phase.kind === "summary" && today && <Summary today={today} loggedIn={status === "in" && !test} test={test} />}
    </div>
  );
}

function RoundHeader({ today, index }: { today: Today; index: number }) {
  const rounds = today.rounds ?? [];
  const r = rounds[index];
  return (
    <div className="lb-round-head">
      <span className="lb-round-no">
        Runde {index + 1}/{rounds.length}
      </span>
      <span className="lb-round-name">{ROUND_NAMES[r.type]}</span>
      <Pips today={today} current={index} />
    </div>
  );
}

/** One square per round: its score colour once done, outlined while current. */
function Pips({ today, current }: { today: Today; current?: number }) {
  return (
    <span className="lb-pips" aria-hidden>
      {(today.rounds ?? []).map((r) => (
        <span
          key={r.index}
          className="lb-pip"
          data-tone={r.status === "done" ? scoreTone(r.score ?? 0) : undefined}
          data-current={r.index === current || undefined}
        />
      ))}
    </span>
  );
}

function Intro({ today, onStart, busy, loggedIn }: { today: Today; onStart: () => void; busy: boolean; loggedIn: boolean }) {
  const rounds = today.rounds ?? [];
  const started = rounds.some((r) => r.status !== "new");
  const secs = Math.round((today.limit_ms ?? 45000) / 1000);
  const season = useSeason();
  return (
    <div className="lb-card lb-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
      <img className="lb-intro-icon" src={season ? SEASON_ICON[season] : "/images/lobble.svg"} alt="" width={88} height={88} />
      {season && (
        <p className="lb-greeting">
          {SEASON_EMOJI[season][0]} {seasonGreeting(season, new Date())} {SEASON_EMOJI[season][1]}
        </p>
      )}
      <p className="lb-kicker">{formatDate(today.date)}</p>
      <h1 className="lb-h1">Lobble #{today.number}</h1>
      <p>Dagens Brawl Stars-quiz på norske spillere. Fem runder, opptil 100 poeng hver.</p>
      <ol className="lb-round-list">
        {rounds.map((r) => (
          <li key={r.index} data-tone={r.status === "done" ? scoreTone(r.score ?? 0) : undefined}>
            <span>{ROUND_NAMES[r.type]}</span>
            <span className="lb-dim">{r.status === "done" ? `${r.score} p` : r.type === "brawler" ? `${secs} s per gjetning` : `${secs} s`}</span>
          </li>
        ))}
      </ol>
      <p className="lb-small">
        Klokka starter når spørsmålet vises, og bare første forsøk teller.
        {loggedIn
          ? " Du er innlogget, så resultatet ditt blir delt i #lobble på Discord-servere du er med i."
          : " Du kan logge inn etterpå for å komme på topplista."}
      </p>
      <button type="button" className="lb-button lb-button-big" onClick={onStart} disabled={busy} autoFocus>
        {started ? "Fortsett" : "Start"}
      </button>
      <p className="lb-small">
        <Link href="/lobble/om/">Hvordan funker det?</Link> · <a href="/hvem-er-med/">Hvem er med?</a>
      </p>
    </div>
  );
}

function formatDate(iso: string): string {
  const s = new Intl.DateTimeFormat("nb-NO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(`${iso}T12:00:00Z`),
  );
  return s.charAt(0).toUpperCase() + s.slice(1); // "Mandag 30. november"
}

function useCountdown(): number | null {
  const [s, setS] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setS(secondsToNextPuzzle(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return s;
}

function Summary({ today, loggedIn, test }: { today: Today; loggedIn: boolean; test: boolean }) {
  const rounds = today.rounds ?? [];
  const scores = rounds.map((r) => r.score ?? 0);
  const total = today.total ?? scores.reduce((a, b) => a + b, 0);
  const max = rounds.length * MAX_PER_ROUND;
  const countdown = useCountdown();
  const [stats, setStats] = useState<MyStats | null>(null);
  const [localStreak, setLocalStreak] = useState(0);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (loggedIn) {
      getBrowserClient()
        .rpc("lobble_my_stats")
        .then(({ data }) => setStats((data as MyStats) ?? null));
    } else {
      const frame = requestAnimationFrame(() => setLocalStreak(streakFrom(Object.keys(localHistory()), today.date)));
      return () => cancelAnimationFrame(frame);
    }
  }, [loggedIn, today.date]);

  const streak = loggedIn ? (stats?.streak ?? 0) : localStreak;
  const text = shareText({ number: today.number, total, max, scores, streak });

  async function share() {
    if (!test) track("lobble_shared", { number: today.number, total });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Kopier teksten:", text);
    }
  }

  return (
    <div className="lb-card lb-center">
      <p className="lb-kicker">Lobble #{today.number}</p>
      <div className="lb-total" data-tone={scoreTone(Math.round((total / max) * 100))}>
        <span className="lb-total-num">{total}</span>
        <span className="lb-total-max">/ {max}</span>
      </div>
      <p className="lb-squares" aria-label={`Poeng per runde: ${scores.join(", ")}`}>
        {text.split("\n")[1]}
      </p>
      {streak >= 1 && (
        <p className="lb-streak">
          🔥 {streak} {streak === 1 ? "dag" : "dager"} på rad
          {stats && stats.best_streak > streak && <span className="lb-dim"> · beste: {stats.best_streak}</span>}
        </p>
      )}

      <button type="button" className="lb-button lb-button-big" onClick={share}>
        {copied ? "Kopiert!" : "Del resultatet"}
      </button>

      {loggedIn && (
        <p className="lb-small">
          Resultatet ditt (poeng og ruter, ingen svar) blir delt i #lobble på Discord-servere du er med i.{" "}
          <Link href="/lobble/om/#discord">Mer om det</Link>
        </p>
      )}

      {!loggedIn && !test && (
        <div className="lb-cta">
          <GuestName initial={today.guest_name ?? null} />
          <p>
            Logg inn med Discord for å ta vare på streaken og poengene dine, og komme på ukes- og månedslista. Da
            blir resultatet ditt også delt i #lobble på Discord-servere du er med i.
          </p>
          <LobbleLogin from="resultat" />
        </div>
      )}

      <ol className="lb-round-list lb-round-list-results">
        {rounds.map((r) => (
          <li key={r.index} data-tone={scoreTone(r.score ?? 0)}>
            <button type="button" onClick={() => setOpen(open === r.index ? null : r.index)} aria-expanded={open === r.index}>
              <span>
                {r.index + 1}. {ROUND_NAMES[r.type]}
              </span>
              <span>{r.score ?? 0} p</span>
            </button>
            {open === r.index && r.result && (
              <div className="lb-round-detail">
                <Reveal view={r} />
              </div>
            )}
          </li>
        ))}
      </ol>

      <p className="lb-next">
        Neste Lobble om <strong>{countdown == null ? "…" : formatCountdown(countdown)}</strong>
      </p>
      <p>
        <Link href="/lobble/topplister/" className="lb-button lb-button-ghost">
          Se topplista
        </Link>
      </p>
    </div>
  );
}

// Not logged in: type a name to be on today's leaderboard as a guest (lobble_set_guest_name, migration
// 032). Only today's list; nothing is kept for later without logging in.
function GuestName({ initial }: { initial: string | null }) {
  const [saved, setSaved] = useState<string | null>(initial);
  const [editing, setEditing] = useState(initial == null);
  const [name, setName] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await getBrowserClient().rpc("lobble_set_guest_name", { p_anon: anonId(), p_name: name });
    setBusy(false);
    if (error) return setError(error.message || "Fikk ikke lagret navnet.");
    track("lobble_guest_named");
    setSaved(data as string);
    setName(data as string);
    setEditing(false);
  }

  if (saved && !editing) {
    return (
      <p>
        Du står på <Link href="/lobble/topplister/">dagens toppliste</Link> som <strong>{saved}</strong> (gjest).{" "}
        <button type="button" className="lb-linkish" onClick={() => setEditing(true)}>
          Endre
        </button>
      </p>
    );
  }
  return (
    <form className="lb-guest-form" onSubmit={save}>
      <label htmlFor="lb-guest-name">Skriv et navn for å komme på dagens toppliste:</label>
      <div>
        <input
          id="lb-guest-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={20}
          minLength={2}
          required
          autoComplete="nickname"
          placeholder="Navn"
        />
        <button type="submit" className="lb-button" disabled={busy || name.trim().length < 2}>
          {busy ? "Lagrer …" : "Lagre"}
        </button>
      </div>
      {error && <p className="lb-error">{error}</p>}
    </form>
  );
}
