import type { Badge, BadgeTier } from "./badges";
import { formatNumber } from "./toplistsBuild";

/** `months`: finished months with the most points, "2026-12". */
export type LobbleStats = { points: number; wins: number; months: Array<{ month: string; points: number }> };

export const LOBBLE_ICON = "/images/lobble.svg";

const TIERS: BadgeTier[] = ["bronze", "silver", "gold", "diamond"];
/** Roughly: a few days, a month, three months and a year of playing every day. */
export const POINT_STEPS = [1_000, 10_000, 30_000, 100_000];
export const WIN_STEPS = [1, 5, 15, 50];

const tierFor = (value: number, steps: number[]): BadgeTier | undefined =>
  TIERS[steps.filter((s) => value >= s).length - 1];

const monthName = new Intl.DateTimeFormat("nb-NO", { month: "long", year: "numeric", timeZone: "UTC" });

/** Months won (newest first), then days as #1 and points. */
export function lobbleBadges({ points, wins, months }: LobbleStats): Badge[] {
  const base = {
    group: "lobble" as const,
    icon: LOBBLE_ICON,
    href: "/lobble/topplister/",
    fill: true,
  };
  const badges: Badge[] = [...months]
    .sort((a, b) => b.month.localeCompare(a.month))
    .map((m) => {
      const name = monthName.format(new Date(`${m.month}-01T00:00:00Z`));
      return {
        ...base,
        id: `lobble-${m.month}`,
        title: `Lobble-vinner ${name}`,
        description: `Flest poeng i ${name}: ${formatNumber(m.points)}`,
        tier: "event",
        chip: name.slice(0, 3).toUpperCase(),
      };
    });
  const winTier = tierFor(wins, WIN_STEPS);
  if (winTier) {
    badges.push({
      ...base,
      id: "lobble-wins",
      title: `${formatNumber(wins)} ${wins === 1 ? "førsteplass" : "førsteplasser"}`,
      description: `Dagens beste i Lobble ${wins === 1 ? "én gang" : `${formatNumber(wins)} ganger`}`,
      tier: winTier,
      chip: "#1",
    });
  }
  const pointTier = tierFor(points, POINT_STEPS);
  if (pointTier) {
    badges.push({
      ...base,
      id: "lobble-points",
      title: `${formatNumber(points)} Lobble-poeng`,
      description: "Poeng til sammen, til og med i går",
      tier: pointTier,
    });
  }
  return badges;
}
