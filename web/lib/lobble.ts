// Lobble (/lobble/): shapes of what the database functions in supabase/migrations/026_lobble.sql
// return, and the pure helpers around them (prompt text, share text, streaks, countdown). The
// game itself is app/lobble/LobbleGame.tsx. Scoring happens only in the database.

export type PlayerOption = { tag: string; name: string };
/** `rarity`: from BrawlAPI, on puzzles generated since it was added (lobble_generate.py). */
export type BrawlerOption = { id: number; name: string; class: string; rarity?: string };

export type BestPrompt = {
  type: "best";
  metric: "winrate" | "sets";
  category: { kind: "brawler" | "map" | "mode"; key: string; label: string; icon: string | null };
  min_sets: number;
  options: PlayerOption[];
};

export type ClosestPrompt = {
  type: "closest";
  stat: string;
  label: string;
  target: number;
  /** A line about the scale, for stats where it isn't obvious (XP level: lowest and highest in Norway). */
  hint?: string;
  options: PlayerOption[];
};

export type BrawlerPlayer = { tag: string; name: string; icon: string | null; sets: number; winrate: number };

export type BrawlerPrompt = {
  type: "brawler";
  /** Three players who have all played the brawler. */
  players?: BrawlerPlayer[];
  /** Puzzles up to 2026-12-08: one player, with the numbers on the round itself. */
  player?: { tag: string; name: string; icon: string | null };
  sets?: number;
  winrate?: number;
  max_guesses: number;
  options: BrawlerOption[];
};

export type Prompt = BestPrompt | ClosestPrompt | BrawlerPrompt;
export type RoundType = Prompt["type"];

export type RankedEntry = {
  tag: string;
  name: string;
  sets: number;
  wins: number;
  winrate: number;
  href?: string | null;
};

export type Clue = { kind: string; label: string; value: string; icon?: string | null };

/** A guess in Gjett brawleren, or a turn where the clock ran out (`skipped`: counts as a wrong guess). */
export type BrawlerGuess =
  | (BrawlerOption & { correct: boolean; class_match: boolean; skipped?: undefined })
  | { skipped: true; id?: undefined; correct?: undefined };

export type BestResult = {
  type: "best";
  score: number;
  /** The guess that was on the list, if any. */
  your: (RankedEntry & { rank: number }) | null;
  /** Guesses that weren't on the list (under min_sets), in order. Each cost 20 of the max. */
  misses: PlayerOption[];
  max_points: number;
  eligible: number;
  top: RankedEntry[];
};

export type ClosestResult = {
  type: "closest";
  score: number;
  target: number;
  your: { tag: string; name: string; value: number | null; href: string | null } | null;
  top: Array<{ tag: string; name: string; value: number; href: string | null; score: number }>;
};

export type BrawlerResult = {
  type: "brawler";
  score: number;
  brawler: BrawlerOption & { icon?: string };
  clues: Clue[];
  href: string | null;
  guesses: BrawlerGuess[];
};

export type RoundResult = BestResult | ClosestResult | BrawlerResult;

export type RoundView = {
  index: number;
  type: RoundType;
  status: "new" | "open" | "done";
  prompt?: Prompt;
  limit_ms?: number;
  remaining_ms?: number;
  /** Hvem er best? while open: players guessed who weren't on the list, and the most still possible. */
  misses?: PlayerOption[];
  max_points?: number;
  /** Gjett brawleren while open: clues so far and the guesses made. */
  clues?: Clue[];
  guesses?: BrawlerGuess[];
  score?: number;
  timed_out?: boolean;
  result?: RoundResult;
  /** Set by lobble_guess: the play's total once every round is done. */
  total?: number | null;
};

export type Today = {
  date: string;
  number: number;
  /** Time per round (per guess in Gjett brawleren) for this puzzle. */
  limit_ms?: number;
  started?: boolean;
  total?: number | null;
  finished_at?: string | null;
  /** The name a guest (not logged in) put on today's leaderboard, if any. */
  guest_name?: string | null;
  logged_in: boolean;
  /** This browser's play was claimed by a user who has logged out since. */
  claimed?: boolean;
  rounds?: RoundView[];
};

export type LeaderboardRow = {
  place: number;
  name: string;
  avatar_url: string | null;
  total: number;
  plays: number;
  is_me: boolean;
  /** Discord id: the player's profile is /lobble/spiller/?id=<profile_id>. */
  profile_id: string | null;
  /** Played without logging in and typed a name: on today's list only. */
  is_guest: boolean;
};

/** lobble_profile (migration 031): a logged-in player's stats and their last 30 results. */
export type Profile = {
  id: string | null;
  name: string;
  avatar_url: string | null;
  is_me: boolean;
  played: number;
  average: number | null;
  best: number | null;
  total_points: number;
  streak: number;
  best_streak: number;
  round_averages: Partial<Record<RoundType, number>>;
  /**
   * Finished days, weeks (Mon-Sun) and months won, among logged-in players (migration 037). Missing
   * before that migration is applied.
   */
  wins?: { day: number; week: number; month: number };
  /** Best placing on a finished day; null before the first one. */
  best_place?: number | null;
  history: {
    date: string;
    number: number;
    total: number;
    /** Placing that day among logged-in players (today: so far), and how many there were. */
    place?: number | null;
    players?: number | null;
    rounds: { type: RoundType; score: number }[];
  }[];
};

export function profileHref(id: string | null | undefined): string {
  return id ? `/lobble/spiller/?id=${encodeURIComponent(id)}` : "/lobble/spiller/";
}

export type MyStats = { streak: number; best_streak: number; played: number; average: number | null };

export const ROUND_NAMES: Record<RoundType, string> = {
  best: "Hvem er best?",
  closest: "Nærmest",
  brawler: "Gjett brawleren",
};

export const MAX_PER_ROUND = 100;

const nb = new Intl.NumberFormat("nb-NO");

export function formatNumber(n: number): string {
  return nb.format(n);
}

export function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)} %`;
}

/** The question of a Hvem er best? round, in three parts around the category chip. */
export function bestQuestion(p: BestPrompt): { before: string; after: string } {
  const prep = p.category.kind === "brawler" ? "med" : p.category.kind === "map" ? "på" : "i";
  const before =
    p.metric === "winrate" ? `Hvem har best win rate ${prep}` : `Hvem har spilt flest sett ${prep}`;
  return { before, after: "i ranked?" };
}

/** The players in a Gjett brawleren round, also for older puzzles with just one. */
export function brawlerPlayers(p: BrawlerPrompt): BrawlerPlayer[] {
  return p.players ?? (p.player ? [{ ...p.player, sets: p.sets ?? 0, winrate: p.winrate ?? 0 }] : []);
}

/** 🟩 80-100, 🟨 40-79, 🟥 0-39. */
export function square(score: number): string {
  return score >= 80 ? "🟩" : score >= 40 ? "🟨" : "🟥";
}

export type ScoreTone = "good" | "ok" | "bad";

export function scoreTone(score: number): ScoreTone {
  return score >= 80 ? "good" : score >= 40 ? "ok" : "bad";
}

export function shareText(input: { number: number; total: number; max: number; scores: number[]; streak: number }): string {
  const lines = [
    `Lobble #${input.number} – ${input.total}/${input.max}`,
    input.scores.map(square).join(""),
  ];
  if (input.streak >= 2) lines.push(`🔥 ${input.streak} dager på rad`);
  lines.push("brawlstarsnorge.com/lobble");
  return lines.join("\n");
}

/** Add days to a YYYY-MM-DD date. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Days in a row with a finished Lobble, counting back from `today` (or from yesterday, when today
 * isn't played yet). `days`: the YYYY-MM-DD dates played.
 */
export function streakFrom(days: Iterable<string>, today: string): number {
  const set = new Set(days);
  let day = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

/** Seconds until midnight in Norway (the next Lobble), from a Date. */
export function secondsToNextPuzzle(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Oslo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return 86400 - (get("hour") * 3600 + get("minute") * 60 + get("second"));
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/** Lower-case, no accents, for matching what someone types against names. */
export function fold(s: string): string {
  return s
    .toLocaleLowerCase("nb")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Names starting with the query first, then names containing it. */
export function searchByName<T extends { name: string }>(items: T[], query: string, max = 8): T[] {
  const q = fold(query);
  if (!q) return [];
  const starts: T[] = [];
  const contains: T[] = [];
  for (const item of items) {
    const name = fold(item.name);
    if (name.startsWith(q) || name.split(/[\s.-]+/).some((w) => w.startsWith(q))) starts.push(item);
    else if (name.includes(q)) contains.push(item);
  }
  return [...starts, ...contains].slice(0, max);
}

export function brawlerIcon(id: number): string {
  return `https://cdn.brawlify.com/brawlers/borders/${id}.png`;
}

// ---------------------------------------------------------------- browser storage

const ANON_COOKIE = "lobble_anon";
const HISTORY_KEY = "lobble_historikk";

function uuid(): string {
  // randomUUID needs a secure context (https / localhost); fall back for plain-http test hosts.
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** This browser's anonymous player id (the lobble_anon cookie), made on first visit. */
export function anonId(): string {
  const found = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${ANON_COOKIE}=`))
    ?.slice(ANON_COOKIE.length + 1);
  if (found && UUID_RE.test(found)) return found;
  const id = uuid();
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ANON_COOKIE}=${id}; Path=/; Max-Age=${400 * 86400}; SameSite=Lax${secure}`;
  return id;
}

// Test mode: on localhost, or on the live site after opening a Lobble page with ?test (remembered
// for the tab). Test games use a separate player id starting with 7e570000, which the database
// saves as a flagged, anonymous play that never counts anywhere (migration 036). Each tab gets its
// own test id, so a new tab (or private window) is a fresh game.
const TEST_KEY = "lobble_test";
const TEST_PREFIX = "7e570000";

export function isTestMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const h = location.hostname;
    if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") return true;
    if (new URLSearchParams(location.search).has("test")) sessionStorage.setItem(TEST_KEY, "1");
    return sessionStorage.getItem(TEST_KEY) === "1";
  } catch {
    return false;
  }
}

/** The id the Lobble functions get as p_anon: this tab's test id in test mode, else anonId(). */
export function playerId(): string {
  if (!isTestMode()) return anonId();
  const key = `${TEST_KEY}_id`;
  const found = sessionStorage.getItem(key);
  if (found && UUID_RE.test(found) && found.startsWith(TEST_PREFIX)) return found;
  const id = TEST_PREFIX + uuid().slice(8);
  sessionStorage.setItem(key, id);
  return id;
}

/** Finished Lobbles in this browser, {date: total}: the streak for players who aren't logged in. */
export function localHistory(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function rememberFinished(date: string, total: number) {
  try {
    const h = localHistory();
    h[date] = total;
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
  } catch {
    /* private mode: no streak, no harm */
  }
}
