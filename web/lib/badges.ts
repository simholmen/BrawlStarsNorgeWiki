import { listHref, listIcon } from "../app/topplister/anchors";
import { PERSON_PAGES, RECORDS } from "./brawlerTrophies";
import { describeContributions, type ContributorRank } from "./contributorRanks";
import { lobbleBadges, type LobbleStats } from "./lobbleBadges";
import { mzWinnerIds } from "./mzTournaments";
import type { Placing } from "./toplistSearch";
import { formatNumber, type CategoryKey } from "./toplistsBuild";

// Badges on person and player pages. Events (tournaments, "first to", Power League, special ones) are the lists
// right below: add a line to give someone a badge, with the slug from their wiki page's address ("zimma") or,
// for a player without one, their tag ("#9V2C9C8"). The rest is worked out from the player's Brawl Stars
// numbers. A new kind of badge also goes in lib/badgeOverview.ts.

/** Who a player is in the lists below: their wiki slug and/or tag. */
export type PlayerIds = string[];

/** A player's ids: wiki slug first, then tag. */
export function playerIds(tag: string | null, slug: string | null | undefined): PlayerIds {
  return [slug, tag].filter((id): id is string => Boolean(id));
}

/** The first entry for any of the player's ids. */
export function lookupFirst<T>(map: Record<string, T>, ids: PlayerIds): T | undefined {
  for (const id of ids) if (map[id] !== undefined) return map[id];
  return undefined;
}

const anyOf = (list: string[], ids: PlayerIds) => ids.some((id) => list.includes(id));

export const MZ_ICON = "/images/klubber/klubb_profilbilde/midnight_zephyr.jpg";

/** Winners of each MZ tournament who are on the site (data: lib/mzTournaments.ts). */
export const MZ_WINNERS: Array<{ number: number; year: number; winners: string[] }> = mzWinnerIds();

/** First in Norway to these trophies, as on the wiki's front page. */
const FIRST_TO_TROPHIES: Record<string, number[]> = {
  bootramp: [1_000, 2_000, 3_000],
  "#9V2C9C8": [4_000, 5_000], // Jesper
  "admiral-aase": [6_000, 10_000],
  zimma: [7_000, 13_000, 14_000],
  "#YJ09J9Q": [8_000], // MusicMaster
  "#CY9QGRJ": [11_000, 12_000], // Manber
  "#2PVR2QGU": [9_000], // Sigurd H.S
  cursed: [15_000, 20_000, 30_000, 40_000, 50_000],
  waterflame: [60_000, 70_000],
  lobb: [80_000, 90_000],
  "#9RGQJGRP": [100_000], // Blasting
  "#PQ8QYL2R0": [150_000], // Nightmare
  nathan: [200_000],
};

/**
 * Highest rank reached in Power League, as on /diverse/rankedhistorie/ (wiki slug, or tag for players without a page). The
 * Brawl Stars API has nothing from Power League. `date`: when they got there.
 */
const POWER_LEAGUE: Record<string, { rank: PowerLeagueRank; date: string }> = {
  cursed: { rank: "Masters", date: "17.08.2021" },
  daniel: { rank: "Masters", date: "07.01.2023" },
  groven: { rank: "Masters", date: "15.12.2023" },
  lobb: { rank: "Masters", date: "26.01.2024" },
  waterflame: { rank: "Masters", date: "12.02.2024" },
  jo: { rank: "Legendary III", date: "03.12.2022" },
  ories: { rank: "Legendary III", date: "18.01.2023" },
  nussi: { rank: "Legendary III", date: "16.10.2023" },
  bindel: { rank: "Legendary II", date: "06.08.2023" },
  zimma: { rank: "Legendary II", date: "04.12.2023" },
  ez: { rank: "Legendary II", date: "17.12.2023" },
  "the-lord-of-dab": { rank: "Legendary I", date: "08.01.2022" },
  joss: { rank: "Legendary I", date: "27.05.2022" },
  "star-virus": { rank: "Legendary I", date: "18.08.2022" },
  frittern: { rank: "Legendary I", date: "26.10.2022" },
  wafels: { rank: "Legendary I", date: "13.02.2023" },
  mantas: { rank: "Legendary I", date: "26.02.2023" },
  "trym-ivar": { rank: "Legendary I", date: "31.03.2023" },
};

/** Who qualified for the Brawl Stars World Finals, per year, newest first. */
export const WORLDS: Array<{ year: number; people: string[]; icon: string }> = [
  { year: 2020, people: ["cursed"], icon: "/images/worlds_2020.png" },
];

const LIQUIPEDIA = "https://liquipedia.net/brawlstars/";

export type TournamentTier = "A" | "B" | "C";
/** `page`: on Liquipedia. `count`: for one line that stands for several tournaments. */
type TournamentPlayed = { tier: TournamentTier; name: string; page?: string; count?: number };

/** Tournaments people have played in, by Liquipedia's tier. No qualifiers. */
const TOURNAMENTS: Record<string, TournamentPlayed[]> = {
  zimma: [
    { tier: "A", name: "DreamHack Summer 2019", page: "DreamHack/2019/Summer" },
    { tier: "B", name: "ESL Italia Championship Spring 2020", page: "ESL/Italia_Championship/2020/Spring" },
  ],
  maty: [{ tier: "A", name: "DreamHack Summer 2019", page: "DreamHack/2019/Summer" }],
  // 2020: March to October. 2021: March, April, June, September, October. 2022: March.
  cursed: [
    { tier: "A", name: "14 Monthly Finals fra 2020 til 2022 (vant i juni 2020)", page: "Cursed", count: 14 },
    { tier: "A", name: "ESL Mobile Challenge Spring 2021 (3. plass)", page: "ESL/Mobile/Challenge/2021/Spring/EU-MENA" },
    { tier: "A", name: "Gamestars Season 1", page: "Gamestars/Season_1" },
    { tier: "B", name: "CODEMAGIC 5K 2020 (2. plass)", page: "CODEMAGIC_Tournament" },
    { tier: "B", name: "Brawl Stars Open 2019 Europe Finals", page: "Brawl_Stars_Open/2019/Europe/Finals" },
    { tier: "B", name: "Brawl Stars Open 2019 Week 1", page: "Brawl_Stars_Open/2019/Europe/Week_1" },
    { tier: "B", name: "Brawl Stars Open 2019 Week 3", page: "Brawl_Stars_Open/2019/Europe/Week_3" },
    { tier: "B", name: "Rush Stars Season 2", page: "Rush_Stars/Season_2/Tier_1" },
    { tier: "B", name: "Queso Cup Starr Park", page: "Queso_Cup/Starr_Park" },
    { tier: "B", name: "Queso Cup Snowtel", page: "Queso_Cup/Snowtel/Division_1" },
    { tier: "B", name: "Queso Cup Once Upon a Brawl", page: "Queso_Cup/Once_Upon_a_Brawl/Europe/Division_1" },
    { tier: "B", name: "Queso Cup The Goldarm Gang", page: "Queso_Cup/The_Goldarm_Gang/Europe/Division_1" },
    { tier: "B", name: "Queso Cup Jurassic Splash", page: "Queso_Cup/Jurassic_Splash/Europe/Division_1" },
    { tier: "B", name: "ESL Benelux Championship Winter 2021", page: "ESL/Benelux_Championship/2021/Winter" },
    { tier: "C", name: "Queso Cup Starr Force (divisjon 2)", page: "Queso_Cup/Starr_Force/Europe/Division_2" },
    { tier: "C", name: "Queso Cup Summer Split (divisjon 2)", page: "Queso_Cup/Summer_Split/Europe/Division_2" },
    { tier: "C", name: "TeddieCup #1", page: "TeddieCup/1" },
    { tier: "C", name: "TeddieCup #2", page: "TeddieCup/2" },
    { tier: "C", name: "Rush Stars Season 1 (tier 2)", page: "Rush_Stars/Season_1/Tier_2" },
    { tier: "C", name: "RPG Nation Brawl Games I", page: "RPG_Nation_Brawl_Games/1" },
  ],
  lobb: [
    { tier: "B", name: "Orion Tournament #36", page: "Orion_Tournament/36" },
    { tier: "B", name: "Time to Win! #14", page: "Time_To_Win/14" },
    { tier: "C", name: "Tc Tournament #8 i 2024 (topp 8)", page: "Tc_Tournament/8" },
    { tier: "C", name: "March Mayhem #3", page: "March_Mayhem/3" },
    { tier: "C", name: "UPCore Esports EMEA #1 i 2025 (topp 8)", page: "UPCore_Esports_EMEA/1" },
    { tier: "C", name: "Eternal x Greg Esports", page: "Eternal_x_Greg_Esports" },
    { tier: "C", name: "Tc Tournament #2", page: "Tc_Tournament/2" },
    { tier: "C", name: "ADWT Open #9", page: "ADWT_Open/9" },
    { tier: "C", name: "Hango Cup #5", page: "Hango_Cup/5" },
    { tier: "C", name: "BC* Birthday Cup", page: "BC*_Birthday_Cup" },
  ],
  waterflame: [
    { tier: "C", name: "Bellus Tournament #10 i 2023 (2. plass)", page: "Bellus_Tournament/10" },
  ],
  movind: [
    { tier: "C", name: "Inner Circle Brawl Tournament #3", page: "Inner_Circle_Brawl_Tournament/3" },
    { tier: "C", name: "Velra Tournament #1", page: "Velra_Tournament/1" },
    { tier: "C", name: "Deadend #3", page: "Deadend/3" },
    { tier: "C", name: "Zenith Followers #5", page: "Zenith_Followers_/5" },
  ],
  obdo: [
    { tier: "C", name: "Copa Europa #1", page: "Copa_Europa" },
  ],
};

/** One-off badges. `icon`: any image under /images/. */
export const SPECIAL: Array<{ person: string; title: string; description: string; icon: string }> = [
  {
    person: "zimma",
    title: "Wiki-grunnlegger",
    description: "Grunnla Brawl Stars Norge Wiki",
    icon: "/images/bsnorge.svg",
  },
];

type PowerLeagueRank = "Legendary I" | "Legendary II" | "Legendary III" | "Masters";

export function powerLeagueBest(ids: PlayerIds): PowerLeagueRank | null {
  return lookupFirst(POWER_LEAGUE, ids)?.rank ?? null;
}

/** Ring colour, lowest to highest; "event" is for badges that aren't about a number. */
export type BadgeTier = "bronze" | "silver" | "gold" | "diamond" | "event";
export type BadgeGroup = "tournament" | "norwegian" | "event" | "lobble" | "place" | "level";
export type Badge = {
  id: string;
  group: BadgeGroup;
  title: string;
  description: string;
  icon: string;
  tier: BadgeTier;
  /** Small label on the badge: "#4", "x36". */
  chip?: string;
  href?: string;
  /** What's behind the badge: a click opens the list. Instead of `href`. */
  links?: Array<{ name: string; href?: string }>;
  /** The icon is a photo or logo that fills the circle. */
  fill?: boolean;
};

export const STEP_TIERS: BadgeTier[] = ["bronze", "silver", "gold", "diamond"];

/** What each step needs, bronze to diamond. A person gets the highest one they've reached. */
export const STEPS: Array<{ key: CategoryKey; steps: [number, number, number, number]; title: (step: number) => string }> = [
  { key: "wins3v3", steps: [10_000, 25_000, 40_000, 60_000], title: (n) => `${formatNumber(n)} 3v3-seire` },
  { key: "showdown", steps: [2_500, 5_000, 7_500, 10_000], title: (n) => `${formatNumber(n)} showdown-seire` },
  { key: "trophies", steps: [50_000, 100_000, 150_000, 200_000], title: (n) => `${formatNumber(n)} trofeer` },
  { key: "prestige3", steps: [1, 3, 5, 10], title: (n) => `${n} Prestige 3` },
  { key: "winStreak", steps: [25, 50, 100, 250], title: (n) => `${n} win streak` },
  { key: "fame", steps: [50_000, 100_000, 200_000, 300_000], title: (n) => `${formatNumber(n)} fame` },
  { key: "maxed", steps: [75, 90, 95, 100], title: (n) => (n === 100 ? "Helt maxet" : `${n} % maxet`) },
];

export const RANK_TIERS: Record<string, BadgeTier> = {
  Mythic: "bronze",
  Legendary: "silver",
  Masters: "gold",
  Pro: "diamond",
};

export const POWER_LEAGUE_TIERS: Record<PowerLeagueRank, BadgeTier> = {
  "Legendary I": "bronze",
  "Legendary II": "silver",
  "Legendary III": "gold",
  Masters: "diamond",
};

export const PLACE_TIERS: BadgeTier[] = ["gold", "silver", "bronze"];

export const TOURNAMENT_TIERS: Record<TournamentTier, BadgeTier> = { A: "gold", B: "silver", C: "bronze" };

/** One badge per tier, listing the tournaments. */
export function tournamentBadges(played: TournamentPlayed[]): Badge[] {
  return (["A", "B", "C"] as const).flatMap((tier) => {
    const list = played.filter((t) => t.tier === tier);
    if (list.length === 0) return [];
    const count = list.reduce((sum, t) => sum + (t.count ?? 1), 0);
    return {
      id: `tournament-${tier}`,
      group: "tournament",
      title: `${tier}-tier turnering`,
      description: count === 1 ? `Spilte ${list[0].name}` : `Spilte ${count} ${tier}-tier turneringer`,
      icon: listIcon("trophies"),
      tier: TOURNAMENT_TIERS[tier],
      chip: tier,
      links: list.map(({ name, page }) => ({ name, href: page && LIQUIPEDIA + page })),
    };
  });
}

function eventBadges(ids: PlayerIds): Badge[] {
  const badges: Badge[] = SPECIAL.filter((s) => ids.includes(s.person)).map(({ title, description, icon }) => ({
    id: title,
    group: "event",
    title,
    description,
    icon,
    tier: "event",
    fill: icon !== "/images/bsnorge.svg",
  }));
  for (const { year, people, icon } of WORLDS) {
    if (!anyOf(people, ids)) continue;
    badges.push({
      id: `worlds-${year}`,
      group: "tournament",
      title: `Worlds ${year}`,
      description: `Kvalifiserte seg til Worlds ${year}`,
      href: `${LIQUIPEDIA}Brawl_Stars_World_Finals/${year}`,
      icon,
      tier: "event",
      fill: true,
    });
  }
  badges.push(...tournamentBadges(lookupFirst(TOURNAMENTS, ids) ?? []));
  for (const t of MZ_WINNERS) {
    if (!anyOf(t.winners, ids)) continue;
    badges.push({
      id: `mz-${t.number}`,
      group: "norwegian",
      title: `MZ Turnering ${t.number} vinner`,
      description: `Vant MZ Turnering #${t.number} i ${t.year}`,
      icon: MZ_ICON,
      tier: "event",
      chip: `#${t.number}`,
      href: `/diverse/mz-turneringer/#mz-${t.number}`,
      fill: true,
    });
  }
  const firsts = lookupFirst(FIRST_TO_TROPHIES, ids);
  if (firsts) {
    badges.push({
      id: "first-trophies",
      group: "event",
      title: `Først til ${formatNumber(firsts[firsts.length - 1])} trofeer`,
      description: `Første i Norge til ${firsts.map(formatNumber).join(", ")} trofeer`,
      icon: listIcon("trophies"),
      tier: "event",
      chip: "1.",
      href: "/wiki/#Prestasjoner",
    });
  }
  const rank35 = RECORDS.filter((r) => r.first && ids.includes(PERSON_PAGES[r.first]));
  if (rank35.length > 0) {
    const brawlers = rank35.map((r) => r.brawler);
    const page = "/diverse/brawler-trofeer/";
    badges.push({
      id: "first-rank-35",
      group: "event",
      title: "Første rank 35",
      description: `Første i Norge til rank 35 med ${brawlers.length > 3 ? `${brawlers.length} brawlere` : brawlers.join(", ")}`,
      icon: listIcon("ranked"),
      tier: "event",
      chip: `x${rank35.length}`,
      ...(brawlers.length > 3
        ? { links: [...brawlers.map((name) => ({ name })), { name: "Se alle på Brawler-trofeer", href: page }] }
        : { href: page }),
    });
  }
  return badges;
}

/** Where a player's badges are in getAllBadges: the tag, or the wiki page for a person without one. */
export function badgeKey(tag: string | null, slug: string): string {
  return tag ?? `wiki:${slug}`;
}

/**
 * Highest rank from the ranked list on Topplister, for players the ranked page doesn't track:
 * the sticker is the tier ("masters"), the detail starts with the label ("Masters I · justert fra …").
 */
export function rankFromPlacings(placings: Placing[]): { label: string; tier: string } | null {
  const entry = placings.find((p) => p.key === "ranked")?.entry;
  if (!entry?.rankIcon || !entry.detail) return null;
  const label = entry.detail.split(" · ")[0];
  return label ? { label, tier: entry.rankIcon[0].toUpperCase() + entry.rankIcon.slice(1) } : null;
}

/** A person's badges: events, Lobble, then top 3 places on Topplister, then numbers with the highest first. */
export function badgesFor(
  /** The player's wiki slug and/or tag (playerIds), for the hand-kept lists (events, Power League). */
  ids: PlayerIds,
  placings: Placing[],
  highestRank: { label: string; tier: string } | null,
  contributor?: ContributorRank,
  lobble?: LobbleStats,
): Badge[] {
  const contributions: Badge[] = [];
  if (contributor) {
    const { place } = contributor;
    contributions.push({
      id: "contributor",
      group: "event",
      title: `Bidragsyter nr. ${place}`,
      description: describeContributions(contributor),
      icon: "/images/bsnorge.svg",
      tier: PLACE_TIERS[place - 1],
      chip: `${place}.`,
    });
  }
  const places = placings
    .filter((p) => p.place <= 3 && p.entry.value > 0)
    .map(
      (p): Badge => ({
        id: `place-${p.key}`,
        group: "place",
        title: `Nr. ${p.place}: ${p.title}`,
        description: `Nummer ${p.place} på Topplister nå`,
        icon: listIcon(p.key),
        tier: PLACE_TIERS[p.place - 1],
        chip: `${p.place}.`,
        href: listHref(p.key, p.entry.tag),
      }),
    );

  const numbers: Badge[] = [];
  const ranked = placings.find((p) => p.key === "ranked");
  if (highestRank && RANK_TIERS[highestRank.tier]) {
    numbers.push({
      id: "rank",
      group: "level",
      title: highestRank.label,
      description: `Har nådd ${highestRank.label} i ranked`,
      icon: `/rankedstats/images/ranks/icon_rank_sticker_${highestRank.tier.toLowerCase()}.png`,
      tier: RANK_TIERS[highestRank.tier],
      href: ranked && listHref("ranked", ranked.entry.tag),
    });
  }
  const powerLeague = lookupFirst(POWER_LEAGUE, ids);
  if (powerLeague) {
    const { rank, date } = powerLeague;
    numbers.push({
      id: "power-league",
      group: "level",
      title: `${rank} i Power League`,
      description: `Nådde ${rank} i Power League ${date}`,
      icon: `/rankedstats/images/ranks/icon_rank_sticker_${rank.split(" ")[0].toLowerCase()}.png`,
      tier: POWER_LEAGUE_TIERS[rank],
      chip: "PL",
      href: "/diverse/rankedhistorie/",
    });
  }
  for (const { key, steps, title } of STEPS) {
    const entry = placings.find((p) => p.key === key)?.entry;
    const reached = entry ? steps.filter((s) => entry.value >= s).length : 0;
    if (!entry || reached === 0) continue;
    numbers.push({
      id: key,
      group: "level",
      title: title(steps[reached - 1]),
      description: `Har ${entry.display ?? formatNumber(entry.value)} nå`,
      icon: listIcon(key),
      tier: STEP_TIERS[reached - 1],
      href: listHref(key, entry.tag),
    });
  }
  numbers.sort((a, b) => STEP_TIERS.indexOf(b.tier) - STEP_TIERS.indexOf(a.tier));
  return [...contributions, ...eventBadges(ids), ...(lobble ? lobbleBadges(lobble) : []), ...places, ...numbers];
}
