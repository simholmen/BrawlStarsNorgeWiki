"use cache";

import "server-only";
import { badgesFor, type Badge } from "./badges";
import { getContributors } from "./contributors";
import { getInGameInfo, getPeople } from "./data";
import { getLobbleStats } from "./lobbleStats";
import { getPlayerStats } from "./playerStats";

/** Everyone's badges, per person slug. Refreshes when any of the numbers behind them do. */
export async function getAllBadges(): Promise<Record<string, Badge[]>> {
  const [people, inGame, stats, contributors, lobble] = await Promise.all([
    getPeople(),
    getInGameInfo(),
    getPlayerStats(),
    getContributors(),
    getLobbleStats(),
  ]);
  return Object.fromEntries(
    people.map(({ slug, bsid }) => {
      const tag = bsid ? `#${bsid.trim().toUpperCase()}` : "";
      return [
        slug,
        badgesFor(slug, stats[tag]?.placings ?? [], inGame[tag]?.highestRank ?? null, contributors[slug], lobble[slug]),
      ];
    }),
  );
}
