"use cache";

import "server-only";
import { cacheLife } from "next/cache";
import { getAllBadges } from "./allBadges";
import { badgeCounts, type BadgeCounts } from "./badgeOverview";
import { badgeKey, lookupFirst, playerIds, type Badge } from "./badges";
import { getInGameInfo, type InGameInfo } from "./data";
import type { LobbleStats } from "./lobbleBadges";
import { getLobbleStats } from "./lobbleStats";
import type { DirectoryPlayer } from "./playerDirectory";
import { getPlayerStats, type PlayerStats } from "./playerStats";
import { getPlayerProfiles, getSitePlayers, type PlayerProfile } from "./sitePlayers";

// One player's share of the numbers, for player and person pages. The functions these read from
// return everyone, and a page that calls them unpacks all of it on every render, which the
// droplet's memory can't take. Pages should use these instead.

export type PlayerNumbers = {
  stats: PlayerStats | null;
  inGame: InGameInfo | null;
  profile: PlayerProfile | null;
  badges: Badge[];
  lobble: LobbleStats | null;
};

/** `tag` with "#", null for a wiki person without one; `slug`: their wiki page, null without one. */
export async function getPlayerNumbers(tag: string | null, slug: string | null): Promise<PlayerNumbers> {
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  const [stats, inGame, profiles, badges, lobble] = await Promise.all([
    getPlayerStats(),
    getInGameInfo(),
    getPlayerProfiles(),
    getAllBadges(),
    getLobbleStats(),
  ]);
  return {
    stats: (tag && stats[tag]) || null,
    inGame: (tag && inGame[tag]) || null,
    profile: (tag && profiles[tag]) || null,
    badges: badges[badgeKey(tag, slug ?? "")] ?? [],
    lobble: lookupFirst(lobble, playerIds(tag, slug)) ?? null,
  };
}

/** How many players have each badge level. */
export async function getBadgeCounts(): Promise<BadgeCounts> {
  cacheLife({ stale: 300, revalidate: 1800, expire: 86400 });
  return badgeCounts(Object.values(await getAllBadges()));
}

/** The player with this tag ("#2GY22JUR"), or the main account when it's a mini's. */
export async function findSitePlayer(tag: string): Promise<DirectoryPlayer | null> {
  cacheLife("hours");
  const players = await getSitePlayers();
  return players.find((p) => p.tag === tag) ?? players.find((p) => p.minis.some((m) => m.tag === tag)) ?? null;
}
