"use client";

import { useEffect, useState } from "react";
import {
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

function Name({ name, href }: { name: string; href?: string | null }) {
  return href ? (
    <a href={href} target="_blank" rel="noopener">
      {name}
    </a>
  ) : (
    <>{name}</>
  );
}

function CountUp({ value }: { value: number }) {
  return <>{formatNumber(useCountUp(value))}</>;
}

export function Reveal({ view }: { view: RoundView }) {
  const r = view.result;
  if (!r || !view.prompt) return null;
  return (
    <div className="lb-reveal">
      {view.timed_out && <p className="lb-banner">Tiden er ute!</p>}
      <ScoreBadge score={r.score} />
      {r.type === "best" && <BestReveal prompt={view.prompt as BestPrompt} r={r} />}
      {r.type === "closest" && <ClosestReveal prompt={view.prompt as ClosestPrompt} r={r} />}
      {r.type === "brawler" && <BrawlerReveal prompt={view.prompt as BrawlerPrompt} r={r} />}
    </div>
  );
}

function BestReveal({ prompt, r }: { prompt: BestPrompt; r: BestResult }) {
  const q = bestQuestion(prompt);
  const winrate = prompt.metric === "winrate";
  return (
    <>
      <p className="lb-recap">
        {q.before} <strong>{prompt.category.label}</strong> {q.after}
      </p>
      <p className="lb-verdict">
        {r.your
          ? `${r.your.name} er nr. ${r.your.rank} av ${r.eligible}.`
          : (r.misses ?? []).length > 0
            ? `Ingen av dem du gjettet har minst ${prompt.min_sets} sett.`
            : "Du svarte ikke."}
      </p>
      {r.your && (r.misses ?? []).length > 0 && (
        <p className="lb-small">
          {r.misses.length} bom ({r.misses.map((m) => m.name).join(", ")}): maks {r.max_points} poeng.
        </p>
      )}
      {!r.your && (r.misses ?? []).length > 0 && (
        <p className="lb-small">Under {prompt.min_sets} sett: {r.misses.map((m) => m.name).join(", ")}.</p>
      )}
      <table className="lb-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Spiller</th>
            <th>{winrate ? "Win rate" : "Sett"}</th>
            <th>{winrate ? "Sett" : "Win rate"}</th>
          </tr>
        </thead>
        <tbody>
          {r.top.map((e, i) => (
            <tr key={e.tag} data-me={r.your?.tag === e.tag || undefined}>
              <td>{i + 1}</td>
              <td>
                <Name name={e.name} href={e.href} />
              </td>
              <td>{winrate ? formatPercent(e.winrate) : formatNumber(e.sets)}</td>
              <td>{winrate ? formatNumber(e.sets) : formatPercent(e.winrate)}</td>
            </tr>
          ))}
          {r.your && r.your.rank > r.top.length && (
            <tr data-me>
              <td>{r.your.rank}</td>
              <td>
                <Name name={r.your.name} href={r.your.href} />
              </td>
              <td>{winrate ? formatPercent(r.your.winrate) : formatNumber(r.your.sets)}</td>
              <td>{winrate ? formatNumber(r.your.sets) : formatPercent(r.your.winrate)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function ClosestReveal({ prompt, r }: { prompt: ClosestPrompt; r: ClosestResult }) {
  const best = r.top[0];
  return (
    <>
      <p className="lb-recap">
        Så nær <strong>{formatNumber(prompt.target)}</strong> {prompt.label} som mulig.
      </p>
      {r.your ? (
        <div className="lb-pick">
          <span className="lb-pick-name">
            <Name name={r.your.name} href={r.your.href} />
          </span>
          <span className="lb-pick-value">
            {r.your.value == null ? "har ikke noe tall her" : <CountUp value={r.your.value} />}
          </span>
        </div>
      ) : (
        <p className="lb-verdict">Du svarte ikke.</p>
      )}
      {best && (
        <>
          <p className="lb-small">Nærmest:</p>
          <table className="lb-table">
            <tbody>
              {r.top.map((e) => (
                <tr key={e.tag} data-me={r.your?.tag === e.tag || undefined}>
                  <td>
                    <Name name={e.name} href={e.href} />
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
      <p className="lb-recap">
        <Name name={prompt.player.name} href={r.href} /> har spilt {formatNumber(prompt.sets)} sett med{" "}
        {r.brawler.name} og vunnet {formatPercent(prompt.winrate)}.
      </p>
      {r.guesses.length > 0 && (
        <ul className="lb-guesses">
          {r.guesses.map((g) => (
            <li key={g.id} data-correct={g.correct || undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Brawlify CDN */}
              <img src={brawlerIcon(g.id)} alt="" width={32} height={32} />
              <span className="lb-guess-name">{g.name}</span>
              <span className="lb-tag" data-tone={g.correct ? "good" : g.class_match ? "ok" : "bad"}>
                {g.correct ? "Riktig!" : g.class}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ol className="lb-clues">
        {r.clues.map((c) => (
          <li key={c.kind} data-open="">
            <span className="lb-clue-label">{c.label}</span>
            <span className="lb-clue-value">{c.value}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
