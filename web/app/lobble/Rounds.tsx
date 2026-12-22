"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  bestQuestion,
  brawlerIcon,
  formatNumber,
  searchByName,
  type BestPrompt,
  type BrawlerOption,
  type BrawlerGuess,
  type BrawlerPrompt,
  type Clue,
  type ClosestPrompt,
  type PlayerOption,
  type RoundView,
} from "@/lib/lobble";
import { rankForElo } from "@/lib/rankFloors";
import BrawlerPlayers from "./BrawlerPlayers";

// The three round types while they're being played: the prompt, the drain-bar timer and the
// autocomplete to answer with. Answers are scored by the database (lobble_guess).

export type RoundProps = {
  view: RoundView;
  /** When this view arrived (performance.now()), to run the clock from remaining_ms. */
  receivedAt: number;
  busy: boolean;
  error: string | null;
  onGuess: (guess: string | null) => void;
};

// ---------------------------------------------------------------- timer

/** The drain bar. Calls onExpire once when it reaches zero. */
export function Timer({
  remainingMs,
  limitMs,
  receivedAt,
  onExpire,
}: {
  remainingMs: number;
  limitMs: number;
  receivedAt: number;
  onExpire: () => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(remainingMs / 1000));
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    const end = receivedAt + remainingMs;
    let frame = 0;
    let fired = false;
    const tick = () => {
      const left = Math.max(0, end - performance.now());
      const frac = left / limitMs;
      if (bar.current) {
        bar.current.style.transform = `scaleX(${frac})`;
        bar.current.dataset.tone = frac > 0.5 ? "good" : frac > 0.25 ? "ok" : "bad";
      }
      setSecondsLeft(Math.ceil(left / 1000));
      if (left <= 0) {
        if (!fired) {
          fired = true;
          expire.current();
        }
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [receivedAt, remainingMs, limitMs]);

  return (
    <div className="lb-timer" role="timer" aria-label={`${secondsLeft} sekunder igjen`}>
      <div className="lb-timer-track">
        <div className="lb-timer-bar" ref={bar} />
      </div>
      <span className="lb-timer-num" data-urgent={secondsLeft <= 3 || undefined}>
        {secondsLeft}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- picker

/** Autocomplete: type, then click / Enter on a suggestion to answer right away. */
function Picker<T extends { name: string }>({
  items,
  keyOf,
  renderItem,
  onPick,
  placeholder,
  disabled,
}: {
  items: T[];
  keyOf: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  onPick: (item: T) => void;
  placeholder: string;
  disabled: boolean;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const results = searchByName(items, query, 6);

  useEffect(() => {
    input.current?.focus();
  }, []);

  function pick(item: T | undefined) {
    if (!item || disabled) return;
    setQuery("");
    setActive(0);
    onPick(item);
  }

  return (
    <div className="lb-picker">
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="go"
        placeholder={placeholder}
        value={query}
        disabled={disabled}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(results[active]);
          }
        }}
      />
      {results.length > 0 && (
        <ul className="lb-picker-list" id={listId} role="listbox">
          {results.map((item, i) => (
            <li key={keyOf(item)} role="option" aria-selected={i === active}>
              <button
                type="button"
                tabIndex={-1}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()} // keep focus (and the phone keyboard)
                onClick={() => pick(item)}
              >
                {renderItem(item)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Player names, with the tag when two share a name. */
function PlayerPicker({
  options,
  onPick,
  disabled,
  exclude,
}: {
  options: PlayerOption[];
  onPick: (tag: string) => void;
  disabled: boolean;
  exclude?: Set<string>;
}) {
  const counts = new Map<string, number>();
  for (const o of options) counts.set(o.name.toLowerCase(), (counts.get(o.name.toLowerCase()) ?? 0) + 1);
  return (
    <Picker
      items={exclude ? options.filter((o) => !exclude.has(o.tag)) : options}
      keyOf={(o) => o.tag}
      onPick={(o) => onPick(o.tag)}
      disabled={disabled}
      placeholder="Skriv et spillernavn …"
      renderItem={(o) => (
        <>
          <span>{o.name}</span>
          {(counts.get(o.name.toLowerCase()) ?? 0) > 1 && <small>{o.tag}</small>}
        </>
      )}
    />
  );
}

function BrawlerPicker({
  options,
  exclude,
  fits,
  onPick,
  disabled,
}: {
  options: BrawlerOption[];
  exclude: Set<number>;
  fits: (o: BrawlerOption) => boolean;
  onPick: (id: number) => void;
  disabled: boolean;
}) {
  return (
    <Picker
      // Brawlers that fit the hints first (the sort is stable, so name order otherwise holds).
      items={options.filter((o) => !exclude.has(o.id)).sort((a, b) => Number(fits(b)) - Number(fits(a)))}
      keyOf={(o) => String(o.id)}
      onPick={(o) => onPick(o.id)}
      disabled={disabled}
      placeholder="Skriv en brawler …"
      renderItem={(o) => (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- Brawlify CDN */}
          <img
            src={brawlerIcon(o.id)}
            alt=""
            width={28}
            height={28}
            loading="lazy"
            data-ruled-out={fits(o) ? undefined : ""}
          />
          <span data-ruled-out={fits(o) ? undefined : ""}>{o.name}</span>
        </>
      )}
    />
  );
}

// Brawler grid sorting. Rarity in game order (BrawlAPI's ids 1-7); classes in the order the game's
// brawler menu groups them. Anything unknown goes last, in name order.
const RARITY_ORDER = ["Common", "Rare", "Super Rare", "Epic", "Mythic", "Legendary", "Ultra Legendary"];
const CLASS_ORDER = ["Damage Dealer", "Tank", "Assassin", "Marksman", "Artillery", "Controller", "Support"];
type GridSort = "name" | "rarity" | "class";
const GRID_SORTS: { key: GridSort; label: string }[] = [
  { key: "name", label: "A–Å" },
  { key: "rarity", label: "Rarity" },
  { key: "class", label: "Class" },
];
const GRID_SORT_KEY = "lobble_brawler_sort";

function savedGridSort(): GridSort {
  try {
    const v = window.localStorage.getItem(GRID_SORT_KEY);
    return v === "rarity" || v === "class" ? v : "name";
  } catch {
    return "name";
  }
}

/** The options in groups for `sort`: one unnamed group for name order. */
function groupBrawlers(options: BrawlerOption[], sort: GridSort): { label: string | null; items: BrawlerOption[] }[] {
  const byName = [...options].sort((a, b) => a.name.localeCompare(b.name, "nb"));
  if (sort === "name") return [{ label: null, items: byName }];
  const order = sort === "rarity" ? RARITY_ORDER : CLASS_ORDER;
  const keyOf = (o: BrawlerOption) => (sort === "rarity" ? o.rarity : o.class) || "Ukjent";
  const groups = new Map<string, BrawlerOption[]>();
  for (const o of byName) {
    const k = keyOf(o);
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "nb"))
    .map(([label, items]) => ({ label, items }));
}

/** Every brawler as a grid of icons, for when you can't remember the name: click one to guess it. */
function BrawlerGrid({
  options,
  exclude,
  fits,
  onPick,
  disabled,
}: {
  options: BrawlerOption[];
  exclude: Set<number>;
  fits: (o: BrawlerOption) => boolean;
  onPick: (id: number) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Remembered between rounds and days, so it's already the way you like it when the clock is running.
  const [sort, setSort] = useState<GridSort>(() => (typeof window === "undefined" ? "name" : savedGridSort()));
  const gridId = useId();
  // Puzzles made before rarity was added have none: then the Rarity button is left out.
  const hasRarity = options.some((o) => o.rarity);
  const shownSort: GridSort = sort === "rarity" && !hasRarity ? "name" : sort;
  const groups = useMemo(() => groupBrawlers(options, shownSort), [options, shownSort]);

  function pickSort(next: GridSort) {
    setSort(next);
    try {
      window.localStorage.setItem(GRID_SORT_KEY, next);
    } catch {
      // Private mode etc.: just not remembered.
    }
  }

  return (
    <div className="lb-brawler-grid-wrap">
      <button
        type="button"
        className="lb-grid-toggle"
        aria-expanded={open}
        aria-controls={gridId}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Skjul brawlere ▲" : "Vis alle brawlere ▼"}
      </button>
      {open && (
        <>
          <div className="lb-grid-sort" role="group" aria-label="Sorter brawlere">
            {GRID_SORTS.filter((s) => s.key !== "rarity" || hasRarity).map((s) => (
              <button key={s.key} type="button" aria-pressed={shownSort === s.key} onClick={() => pickSort(s.key)}>
                {s.label}
              </button>
            ))}
          </div>
          <ul className="lb-brawler-grid" id={gridId} key={shownSort}>
            {groups.map((g) => [
              g.label && (
                <li key={`h-${g.label}`} className="lb-grid-group">
                  {g.label}
                </li>
              ),
              ...g.items.map((o) => {
                const guessed = exclude.has(o.id);
                const ruledOut = !guessed && !fits(o);
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      disabled={disabled || guessed}
                      data-guessed={guessed ? "" : undefined}
                      data-ruled-out={ruledOut ? "" : undefined}
                      title={
                        guessed ? `${o.name} (allerede gjettet)` : ruledOut ? `${o.name} (passer ikke med hintene)` : o.name
                      }
                      onClick={() => {
                        setOpen(false);
                        onPick(o.id);
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- Brawlify CDN */}
                      <img src={brawlerIcon(o.id)} alt="" width={44} height={44} loading="lazy" />
                      <span>{o.name}</span>
                    </button>
                  </li>
                );
              }),
            ])}
          </ul>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- shared bits

function GiveUp({ onGuess, busy, label = "Gi opp" }: { onGuess: (g: null) => void; busy: boolean; label?: string }) {
  return (
    <button type="button" className="lb-link-button" onClick={() => onGuess(null)} disabled={busy}>
      {label}
    </button>
  );
}

/** `onExpire` defaults to giving up; Gjett brawleren skips to the next hint instead. */
function RoundTimer({
  view,
  receivedAt,
  onGuess,
  onExpire,
}: Pick<RoundProps, "view" | "receivedAt" | "onGuess"> & { onExpire?: () => void }) {
  return (
    <Timer
      remainingMs={view.remaining_ms ?? 0}
      limitMs={view.limit_ms ?? 45000}
      receivedAt={receivedAt}
      onExpire={onExpire ?? (() => onGuess(null))}
    />
  );
}

/** A turn where the clock ran out, in the list of guesses. */
export function SkippedGuess() {
  return (
    <li data-wrong="">
      <span className="lb-guess-skip" aria-hidden>
        ⏱
      </span>
      <span className="lb-guess-name">Tiden gikk ut</span>
      <span className="lb-tag" data-tone="bad">
        Nytt hint
      </span>
    </li>
  );
}

// ---------------------------------------------------------------- Hvem er best?

export function BestRound({ view, receivedAt, busy, error, onGuess }: RoundProps) {
  const p = view.prompt as BestPrompt;
  const q = bestQuestion(p);
  const misses = view.misses ?? [];
  const max = view.max_points ?? 100;
  return (
    <>
      <RoundTimer view={view} receivedAt={receivedAt} onGuess={onGuess} />
      <div className="lb-question">
        <p>{q.before}</p>
        <div className="lb-chip-big">
          {p.category.icon && (
            // eslint-disable-next-line @next/next/no-img-element -- CDN / static icon
            <img src={p.category.icon} alt="" width={56} height={56} />
          )}
          <span>{p.category.label}</span>
        </div>
        <p>{q.after}</p>
        <p className="lb-small">
          Bare spillere med minst {p.min_sets} sett er på lista. Jo høyere spilleren din er, jo flere poeng. Bommer du,
          kan du prøve igjen for 20 færre poeng.
        </p>
      </div>
      {misses.length > 0 && (
        <ul className="lb-guesses">
          {misses.map((m) => (
            <li key={m.tag} data-wrong="">
              <span className="lb-guess-name">{m.name}</span>
              <span className="lb-tag" data-tone="bad">
                Under {p.min_sets} sett ✗
              </span>
            </li>
          ))}
        </ul>
      )}
      {misses.length > 0 && (
        <p className="lb-small">
          Forsøk {misses.length + 1} av 5 · maks {max} poeng nå
        </p>
      )}
      <PlayerPicker
        options={p.options}
        onPick={onGuess}
        disabled={busy}
        exclude={new Set(misses.map((m) => m.tag))}
      />
      {error && <p className="lb-error">{error}</p>}
      <GiveUp onGuess={onGuess} busy={busy} />
    </>
  );
}

// ---------------------------------------------------------------- Nærmest

export function ClosestRound({ view, receivedAt, busy, error, onGuess }: RoundProps) {
  const p = view.prompt as ClosestPrompt;
  return (
    <>
      <RoundTimer view={view} receivedAt={receivedAt} onGuess={onGuess} />
      <div className="lb-question">
        <p>Nevn en spiller med så nær</p>
        <div className="lb-target">
          <span className="lb-target-num">{formatNumber(p.target)}</span>
          <span className="lb-target-label">{p.label}</span>
          {p.stat === "ranked_elo" && <EloRank elo={p.target} />}
        </div>
        <p>som mulig.</p>
        {p.hint && <p className="lb-hint">{p.hint}</p>}
        <p className="lb-small">Alle på Topplister er med.</p>
      </div>
      <PlayerPicker options={p.options} onPick={onGuess} disabled={busy} />
      {error && <p className="lb-error">{error}</p>}
      <GiveUp onGuess={onGuess} busy={busy} />
    </>
  );
}

/** For an elo target: the rank it's in, "Legendary II" with its sticker. Nothing below Diamond. */
export function EloRank({ elo }: { elo: number }) {
  const rank = rankForElo(elo);
  if (!rank) return null;
  return (
    <span className="lb-target-rank">
      {/* eslint-disable-next-line @next/next/no-img-element -- static file served by Caddy */}
      <img src={`/rankedstats/images/ranks/icon_rank_sticker_${rank.icon}.png`} alt="" width={26} height={26} />
      {rank.label}
    </span>
  );
}

// ---------------------------------------------------------------- Gjett brawleren

// The order the database opens them in (lobble_brawler_clues): the first is open from the start.
const CLUE_LABELS = ["Mest spilte mode", "Class", "Rarity", "Mest spilte map"];

/** Whether a brawler still fits what's known: the class and rarity hints, and wrong guesses whose
 *  class matched or didn't. Brawlers without a rarity aren't ruled out by it. */
function brawlerFits(clues: Clue[], guesses: BrawlerGuess[]): (o: BrawlerOption) => boolean {
  const cls = clues.find((c) => c.kind === "class")?.value;
  const rarity = clues.find((c) => c.kind === "rarity")?.value;
  const classIs = new Set<string>();
  const classNot = new Set<string>();
  for (const g of guesses) {
    if (g.skipped) continue;
    (g.class_match ? classIs : classNot).add(g.class);
  }
  return (o) =>
    (!cls || o.class === cls) &&
    (!rarity || !o.rarity || o.rarity === rarity) &&
    [...classIs].every((c) => o.class === c) &&
    !classNot.has(o.class);
}

export function BrawlerRound({ view, receivedAt, busy, error, onGuess }: RoundProps) {
  const p = view.prompt as BrawlerPrompt;
  const guesses = view.guesses ?? [];
  const clues = view.clues ?? [];
  const exclude = new Set(guesses.flatMap((g) => (g.skipped ? [] : [g.id])));
  const fits = brawlerFits(clues, guesses);
  return (
    <>
      <RoundTimer view={view} receivedAt={receivedAt} onGuess={onGuess} onExpire={() => onGuess("skip")} />
      <div className="lb-question">
        <p>Hvilken brawler er dette i ranked?</p>
        <BrawlerPlayers prompt={p} />
      </div>

      <p className="lb-clues-title">Hint:</p>
      <ol className="lb-clues">
        {CLUE_LABELS.map((label, i) => {
          const clue = clues[i];
          return (
            <li key={label} data-open={clue ? "" : undefined}>
              <span className="lb-clue-label">{clue?.label ?? label}</span>
              <span className="lb-clue-value">
                {clue ? (
                  <>
                    {clue.icon && (
                      // eslint-disable-next-line @next/next/no-img-element -- static mode icon
                      <img src={clue.icon} alt="" width={20} height={20} />
                    )}
                    {clue.value}
                  </>
                ) : (
                  "🔒"
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {guesses.length > 0 && (
        <ul className="lb-guesses">
          {guesses.map((g, i) =>
            g.skipped ? (
              <SkippedGuess key={`skip-${i}`} />
            ) : (
              <li key={g.id} data-wrong="">
                {/* eslint-disable-next-line @next/next/no-img-element -- Brawlify CDN */}
                <img src={brawlerIcon(g.id)} alt="" width={32} height={32} />
                <span className="lb-guess-name">{g.name}</span>
                <span className="lb-tag" data-tone="bad">
                  ✗ Feil
                </span>
              </li>
            ),
          )}
        </ul>
      )}

      <p className="lb-small">
        Gjetning {guesses.length + 1} av {p.max_guesses} · {100 - 20 * guesses.length} poeng hvis du har rett nå
      </p>
      <BrawlerPicker
        options={p.options}
        exclude={exclude}
        fits={fits}
        onPick={(id) => onGuess(String(id))}
        disabled={busy}
      />
      <BrawlerGrid
        options={p.options}
        exclude={exclude}
        fits={fits}
        onPick={(id) => onGuess(String(id))}
        disabled={busy}
      />
      {error && <p className="lb-error">{error}</p>}
      <GiveUp onGuess={onGuess} busy={busy} />
    </>
  );
}
