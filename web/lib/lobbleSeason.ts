// Lobble's holiday looks, by the date in Norway (when the puzzle changes): Christmas on 23-25
// December, New Year on 31 December and 1 January.

export type Season = "jul" | "nyttar" | null;

/** The holiday days by Norwegian date: the season and what to call the day. */
const DAYS: Record<string, { season: Exclude<Season, null>; greeting: string }> = {
  "12-23": { season: "jul", greeting: "Lille julaften" },
  "12-24": { season: "jul", greeting: "God jul!" },
  "12-25": { season: "jul", greeting: "1. juledag" },
  "12-31": { season: "nyttar", greeting: "Godt nyttår!" },
  "01-01": { season: "nyttar", greeting: "Godt nytt år!" },
};

/** The greeting for a season forced on another day. */
const DEFAULT_GREETING: Record<Exclude<Season, null>, string> = { jul: "God jul!", nyttar: "Godt nyttår!" };

/** What each season puts on either side of the greeting. */
export const SEASON_EMOJI: Record<Exclude<Season, null>, [string, string]> = { jul: ["🎄", "🎅"], nyttar: ["🎆", "🥳"] };

export const SEASON_ICON: Record<Exclude<Season, null>, string> = {
  jul: "/images/lobble_jul.svg",
  nyttar: "/images/lobble_nyttar.svg",
};

function osloMonthDay(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", month: "2-digit", day: "2-digit" }).formatToParts(now);
  return `${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
}

/** The season on this day in Norway. `force` (?sesong=jul, ?sesong=nyttar or ?sesong=av in the
 *  address) overrides it, to check a look on other days. */
export function seasonOf(now: Date, force?: string | null): Season {
  if (force === "jul" || force === "nyttar") return force;
  if (force === "av") return null;
  return DAYS[osloMonthDay(now)]?.season ?? null;
}

/** The day's greeting, e.g. "Lille julaften"; on other days the season's own. */
export function seasonGreeting(season: Exclude<Season, null>, now: Date): string {
  const day = DAYS[osloMonthDay(now)];
  return day?.season === season ? day.greeting : DEFAULT_GREETING[season];
}
