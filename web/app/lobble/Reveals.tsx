"use client";

import { useEffect, useState } from "react";
import {
  ROUND_NAMES,
  bestQuestion,
  brawlerIcon,
  formatNumber,
  formatPercent,
  scoreTone,
  type BestPrompt,
  type BestResult,
  type BrawlerPrompt,
  type BrawlerResult,
  type ClosestPrompt,
  type ClosestResult,
  type RoundView,
} from "@/lib/lobble";
import BrawlerPlayers from "./BrawlerPlayers";
import { EloRank, SkippedGuess } from "./Rounds";

// What's shown after a round: the score popping in, the answer counting up, and every player
// linked to their wiki / ranked / Topplister page.

/** Counts from 0 up to `value` over `ms` (ease-out). */
export function useCountUp(value: number, ms = 800): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const frame = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(frame);
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return shown;
}

export function ScoreBadge({ score }: { score: number }) {
  const shown = useCountUp(score, 600);
  return (
    <div className="lb-score" data-tone={scoreTone(score)}>
      <span className="lb-score-num">{shown}</span>
      <span className="lb-score-max">/ 100</span>
    </div>
  );
}

function CountUp({ value }: { value: number }) {
  return <>{formatNumber(useCountUp(value))}</>;
}

/**
 * `player`: whose answers these are, when it isn't the viewer's own (a profile), so the text says
 * "Lobb svarte ikke." instead of "Du svarte ikke.".
 */
export function Reveal({ view, player }: { view: RoundView; player?: string }) {
  const r = view.result;
  if (!r || !view.prompt) return null;
  return (
    <div className="lb-reveal">
      {view.timed_out && <p className="lb-banner">Tiden er ute!</p>}
      <ScoreBadge score={r.score} />
      {r.type === "best" && <BestReveal prompt={view.prompt as BestPrompt} r={r} player={player} />}
      {r.type === "closest" && <ClosestReveal prompt={view.prompt as ClosestPrompt} r={r} player={player} />}
      {r.type === "brawler" && <BrawlerReveal prompt={view.prompt as BrawlerPrompt} r={r} />}
    </div>
  );
}

function BestReveal({ prompt, r, player }: { prompt: BestPrompt; r: BestResult; player?: string }) {
  const q = bestQuestion(prompt);
  return (
    <>
      <p className="lb-recap">
        {q.before} <strong>{prompt.category.label}</strong> {q.after}
      </p>
      <p className="lb-verdict">
        {r.your
          ? `${r.your.name} er nr. ${r.your.rank} av ${r.eligible}.`
          : (r.misses ?? []).length > 0
            ? `Ingen av dem ${player ?? "du"} gjettet har minst ${prompt.min_sets} sett.`
            : `${player ?? "Du"} svarte ikke.`}
      </p>
      {r.your && (r.misses ?? []).length > 0 && (
        <p className="lb-small">
          {r.misses.length} bom ({r.misses.map((m) => m.name).join(", ")}): maks {r.max_points} poeng.
        </p>
      )}
      {!r.your && (r.misses ?? []).length > 0 && (
        <p className="lb-small">Under {prompt.min_sets} sett: {r.misses.map((m) => m.name).join(", ")}.</p>
      )}
      <table className="lb-table lb-best-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Spiller</th>
            <th>Sett</th>
            <th>Win rate</th>
          </tr>
        </thead>
        <tbody>
          {r.top.map((e, i) => (
            <tr key={e.tag} data-me={r.your?.tag === e.tag || undefined}>
              <td>{i + 1}</td>
              <td>
                {e.name}
              </td>
              <td>{formatNumber(e.sets)}</td>
              <td>{formatPercent(e.winrate)}</td>
            </tr>
          ))}
          {r.your && r.your.rank > r.top.length && (
            <tr data-me>
              <td>{r.your.rank}</td>
              <td>
                {r.your.name}
              </td>
              <td>{formatNumber(r.your.sets)}</td>
              <td>{formatPercent(r.your.winrate)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function ClosestReveal({ prompt, r, player }: { prompt: ClosestPrompt; r: ClosestResult; player?: string }) {
  const best = r.top[0];
  return (
    <>
      <p className="lb-recap">
        Så nær <strong>{formatNumber(prompt.target)}</strong> {prompt.label}
        {prompt.stat === "ranked_elo" && (
          <>
            {" "}
            <EloRank elo={prompt.target} />
          </>
        )}{" "}
        som mulig.
      </p>
      {r.your ? (
        <div className="lb-pick">
          <span className="lb-pick-name">
            {r.your.name}
          </span>
          <span className="lb-pick-value">
            {r.your.value == null ? "har ikke noe tall her" : <CountUp value={r.your.value} />}
          </span>
        </div>
      ) : (
        <p className="lb-verdict">{player ?? "Du"} svarte ikke.</p>
      )}
      {best && (
        <>
          <p className="lb-small">Nærmest:</p>
          <table className="lb-table">
            <tbody>
              {r.top.map((e) => (
                <tr key={e.tag} data-me={r.your?.tag === e.tag || undefined}>
                  <td>
                    {e.name}
                  </td>
                  <td>{formatNumber(e.value)}</td>
                  <td className="lb-dim">{e.score} p</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}

function BrawlerReveal({ prompt, r }: { prompt: BrawlerPrompt; r: BrawlerResult }) {
  return (
    <>
      <div className="lb-brawler-answer">
        {/* eslint-disable-next-line @next/next/no-img-element -- Brawlify CDN */}
        <img src={r.brawler.icon ?? brawlerIcon(r.brawler.id)} alt="" width={96} height={96} />
        <div>
          <strong>{r.brawler.name}</strong>
          <span className="lb-dim">{r.brawler.class}</span>
        </div>
      </div>
      <BrawlerPlayers prompt={prompt} />
      {r.guesses.length > 0 && (
        <ul className="lb-guesses">
          {r.guesses.map((g, i) =>
            g.skipped ? (
              <SkippedGuess key={`skip-${i}`} />
            ) : (
              <li key={g.id} data-correct={g.correct || undefined} data-wrong={g.correct ? undefined : ""}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Brawlify CDN */}
                <img src={brawlerIcon(g.id)} alt="" width={32} height={32} />
                <span className="lb-guess-name">{g.name}</span>
                <span className="lb-tag" data-tone={g.correct ? "good" : "bad"}>
                  {g.correct ? "✓ Riktig!" : "✗ Feil"}
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      <ol className="lb-clues">
        {r.clues.filter((c) => c.kind !== "letter").map((c) => (
          <li key={c.kind} data-open="">
            <span className="lb-clue-label">{c.label}</span>
            <span className="lb-clue-value">{c.value}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

/** A finished play's rounds, each opening to its reveal (a Lobble profile's past days). */
export function RoundResults({ rounds, player }: { rounds: RoundView[]; player?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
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
              <Reveal view={r} player={player} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
