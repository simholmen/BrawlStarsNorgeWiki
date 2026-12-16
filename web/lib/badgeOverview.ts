import { listIcon } from "../app/topplister/anchors";
import {
  MZ_ICON,
  MZ_WINNERS,
  PLACE_TIERS,
  POWER_LEAGUE_TIERS,
  RANK_TIERS,
  SPECIAL,
  STEPS,
  STEP_TIERS,
  TOURNAMENT_TIERS,
  WORLDS,
  type Badge,
  type BadgeGroup,
  type BadgeTier,
} from "./badges";
import { LOBBLE_ICON, POINT_STEPS, WIN_STEPS, type LobbleStats } from "./lobbleBadges";
import type { Placing } from "./toplistSearch";
import { formatNumber, type CategoryKey } from "./toplistsBuild";

// "Alle badges" on person pages: every kind of badge, how to get it, how many have each level, and
// how far the person is. Who has what is read from the badges themselves (lib/badges.ts).

type Level = { label: string; tier: BadgeTier; test: (b: Badge) => boolean };
type Kind = {
  id: string;
  group: BadgeGroup;
  title: string;
  info: string;
  icon: string;
  fill?: boolean;
  /** Can't be earned any more. */
  closed?: boolean;
  levels: Level[];
  /** For levels reached by a number: what each needs, and the unit if it isn't a plain count. */
  steps?: { needs: number[]; percent?: boolean };
};

export type OverviewLevel = { label: string; tier: BadgeTier; count: number; has: boolean };
export type OverviewItem = Pick<Kind, "id" | "group" | "title" | "info" | "icon" | "fill" | "closed"> & {
  levels: OverviewLevel[];
  has: boolean;
  /** Levels go bronze to diamond. */
  climbs: boolean;
  /** The best level the person has. */
  tier: BadgeTier | null;
  /** "Har 34 395. Mangler 5 605 til gull." */
  status: string | null;
};

export const TIER_NAME: Record<BadgeTier, string> = {
  bronze: "bronse",
  silver: "sølv",
  gold: "gull",
  diamond: "diamant",
  event: "",
};

/** Bronze to diamond. Someone with gold has been through bronze and silver, so counts there too. */
const climb = (id: string, labels: string[]): Level[] =>
  labels.map((label, i) => ({
    label,
    tier: STEP_TIERS[i],
    test: (b) => b.id === id && STEP_TIERS.indexOf(b.tier) >= i,
  }));

const places = (test: (b: Badge) => boolean): Level[] =>
  PLACE_TIERS.map((tier, i) => ({ label: `Nr. ${i + 1}`, tier, test: (b) => test(b) && b.tier === tier }));

/** Just the badge, no levels to name. */
const single = (test: (b: Badge) => boolean): Level[] => [{ label: "", tier: "event", test }];

const STEP_TEXT: Partial<Record<CategoryKey, [title: string, info: string]>> = {
  wins3v3: ["3v3-seire", "Vinn 3v3-kamper."],
  showdown: ["Showdown-seire", "Vinn i Showdown, solo og duo til sammen."],
  trophies: ["Trofeer", "Samle trofeer. Teller det du har nå."],
  prestige3: ["Prestige 3", "Få brawlere til Prestige 3."],
  winStreak: ["Win streak", "Vinn mange kamper på rad med én brawler. Teller den lengste du har hatt."],
  fame: ["Fame", "Samle fame i Brawl Stars."],
  maxed: ["Maxet konto", "Oppgrader brawlerne dine. Teller hvor mye av kontoen som er maxet."],
};

const KINDS: Kind[] = [
  ...STEPS.map(({ key, steps }): Kind => {
    const [title, info] = STEP_TEXT[key]!;
    const percent = key === "maxed";
    return {
      id: key,
      group: "level",
      title,
      info,
      icon: listIcon(key),
      levels: climb(key, steps.map((n) => (percent ? `${n} %` : formatNumber(n)))),
      steps: { needs: steps, percent },
    };
  }),
  {
    id: "rank",
    group: "level",
    title: "Ranked",
    info: "Nå Mythic eller høyere i ranked. Teller det høyeste du har hatt.",
    icon: listIcon("ranked"),
    levels: climb("rank", Object.keys(RANK_TIERS)),
  },
  {
    id: "power-league",
    group: "level",
    title: "Power League",
    info: "Høyeste rank i Power League, som ble byttet ut med ranked.",
    icon: "/rankedstats/images/ranks/icon_rank_sticker_masters.png",
    closed: true,
    levels: climb("power-league", Object.keys(POWER_LEAGUE_TIERS)),
  },
  {
    id: "lobble-points",
    group: "lobble",
    title: "Lobble-poeng",
    info: "Spill Lobble innlogget og samle poeng.",
    icon: LOBBLE_ICON,
    fill: true,
    levels: climb("lobble-points", POINT_STEPS.map(formatNumber)),
    steps: { needs: POINT_STEPS },
  },
  {
    id: "lobble-wins",
    group: "lobble",
    title: "Førsteplasser i Lobble",
    info: "Få flest poeng av alle en dag. Delt førsteplass teller også.",
    icon: LOBBLE_ICON,
    fill: true,
    levels: climb("lobble-wins", WIN_STEPS.map(formatNumber)),
    steps: { needs: WIN_STEPS },
  },
  {
    id: "lobble-month",
    group: "lobble",
    title: "Månedens Lobble-vinner",
    info: "Få flest poeng til sammen i en måned. Deles ut når måneden er over.",
    icon: LOBBLE_ICON,
    fill: true,
    levels: single((b) => /^lobble-\d{4}-\d{2}$/.test(b.id)),
  },
  {
    id: "place",
    group: "place",
    title: "Topp 3 på Topplister",
    info: "Vær blant de tre beste på en av topplistene. Du mister den hvis noen går forbi deg.",
    icon: listIcon("total"),
    levels: places((b) => b.group === "place"),
  },
  {
    id: "contributor",
    group: "event",
    title: "Bidragsyter",
    info: "Vær blant de tre som bidrar mest til wikien: redigeringer, spillere lagt til og bilder. Zimma er ikke med.",
    icon: "/images/bsnorge.svg",
    levels: places((b) => b.id === "contributor"),
  },
  {
    id: "worlds",
    group: "tournament",
    title: "Worlds",
    info: "Kvalifiser deg til Worlds, VM i Brawl Stars. Hvert år har sin egen badge.",
    icon: WORLDS[0].icon,
    fill: true,
    levels: WORLDS.map(({ year }) => ({ label: `Worlds ${year}`, tier: "event", test: (b) => b.id === `worlds-${year}` })),
  },
  {
    id: "tournament",
    group: "tournament",
    title: "A-, B- og C-tier turneringer",
    info: "Spill i en turnering som har A-, B- eller C-tier på Liquipedia. A er størst av de tre. Kvalifiseringer teller ikke.",
    icon: listIcon("trophies"),
    levels: Object.entries(TOURNAMENT_TIERS).map(([tier, colour]) => ({
      label: `${tier}-tier`,
      tier: colour,
      test: (b) => b.id === `tournament-${tier}`,
    })),
  },
  {
    id: "mz",
    group: "norwegian",
    title: "MZ Turnering-vinner",
    info: "Vinn en MZ Turnering. Hver turnering har sin egen badge.",
    icon: MZ_ICON,
    fill: true,
    levels: MZ_WINNERS.map((t) => ({ label: `#${t.number}`, tier: "event", test: (b) => b.id === `mz-${t.number}` })),
  },
  {
    id: "first-trophies",
    group: "event",
    title: "Først til trofeer",
    info: "Vær den første i Norge til en ny milepæl i trofeer.",
    icon: listIcon("trophies"),
    levels: single((b) => b.id === "first-trophies"),
  },
  {
    id: "first-rank-35",
    group: "event",
    title: "Første rank 35",
    info: "Første i Norge til rank 35 med en brawler, i det gamle trofé-systemet.",
    icon: listIcon("ranked"),
    closed: true,
    levels: single((b) => b.id === "first-rank-35"),
  },
  ...SPECIAL.map(
    (s): Kind => ({
      id: s.title,
      group: "event",
      title: s.title,
      info: `${s.description}.`,
      icon: s.icon,
      fill: s.icon !== "/images/bsnorge.svg",
      closed: true,
      levels: single((b) => b.id === s.title),
    }),
  ),
];

function progress(kind: Kind, value: number): string {
  const { needs, percent } = kind.steps!;
  const format = (n: number) => (percent ? `${n.toFixed(1).replace(".", ",")} %` : formatNumber(n));
  const next = needs.findIndex((n) => value < n);
  if (next === -1) return `Har ${format(value)}. Høyeste nivå!`;
  // Percent has one decimal, as on Topplister, but 99.99 isn't "100,0 %".
  const has = percent ? Math.min(Math.round(value * 10) / 10, needs[next] - 0.1) : value;
  return `Har ${format(has)}. Mangler ${format(needs[next] - has)} til ${TIER_NAME[STEP_TIERS[next]]}.`;
}

/** How many have each level, per kind of badge. */
export type BadgeCounts = Record<string, number[]>;

/** `everyone`: a list of badges per player on the site. */
export function badgeCounts(everyone: Badge[][]): BadgeCounts {
  return Object.fromEntries(
    KINDS.map(({ id, levels }) => [id, levels.map(({ test }) => everyone.filter((badges) => badges.some(test)).length)]),
  );
}

/** `own`: the player's badges. */
export function badgeOverview(own: Badge[], counts: BadgeCounts, placings: Placing[], lobble?: LobbleStats): OverviewItem[] {
  return KINDS.map((kind) => {
    const { id, group, title, info, icon, fill, closed } = kind;
    const levels = kind.levels.map(({ label, tier, test }, i) => ({
      label,
      tier,
      count: counts[id]?.[i] ?? 0,
      has: own.some(test),
    }));
    const mine = own.filter((b) => kind.levels.some((l) => l.test(b)));
    const value =
      id === "lobble-points" ? lobble?.points : id === "lobble-wins" ? lobble?.wins : placings.find((p) => p.key === id)?.entry.value;
    let status: string | null = null;
    if (kind.steps) status = value === undefined ? null : progress(kind, value);
    else if (mine.length > 0) status = mine.map((b) => (group === "place" || id === "lobble-month" ? b.title : b.description)).join(" · ");
    // Place levels go from best to lowest, the others from lowest to best: the badges know.
    const tier = mine.map((b) => b.tier).sort((a, b) => STEP_TIERS.indexOf(b) - STEP_TIERS.indexOf(a))[0] ?? null;
    return { id, group, title, info, icon, fill, closed, levels, climbs: levels.length === STEP_TIERS.length && levels[3].tier === "diamond", has: mine.length > 0, tier, status };
  });
}
