"use cache";

import "server-only";
import { badgeKey, badgesFor, lookupFirst, playerIds, rankFromPlacings, type Badge } from "./badges";
import { getContributors } from "./contributors";
import { getInGameInfo, getPeople } from "./data";
import { getLobbleStats } from "./lobbleStats";
import { getPlayerStats } from "./playerStats";
import { tagOf } from "./rankedTag";
import { getSitePlayers } from "./sitePlayers";

/**
 * Everyone's badges, by badgeKey: every player on the site by tag ("#2GY22JUR"), plus wiki people
 * without a tag. Hand-kept badges and logins (lib/accounts.ts) name a player by wiki slug or tag.
 * Refreshes when any of the numbers behind them do.
 */
export async function getAllBadges(): Promise<Record<string, Badge[]>> {
  const [players, people, inGame, stats, contributors, lobble] = await Promise.all([
    getSitePlayers(),
    getPeople(),
    getInGameInfo(),
    getPlayerStats(),
    getContributors(),
    getLobbleStats(),
  ]);
  const all: Record<string, Badge[]> = {};
  for (const { tag, wiki } of players) {
    const ids = playerIds(tag, wiki?.slug);
    const placings = stats[tag]?.placings ?? [];
    const rank = inGame[tag]?.highestRank ?? rankFromPlacings(placings);
    all[tag] = badgesFor(ids, placings, rank, lookupFirst(contributors, ids), lookupFirst(lobble, ids));
  }
  for (const { slug, bsid } of people) {
    if (tagOf(bsid)) continue;
    all[badgeKey(null, slug)] = badgesFor([slug], [], null, contributors[slug], lobble[slug]);
  }
  return all;
}
