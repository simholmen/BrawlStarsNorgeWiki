import { PERSON_BY_ACCOUNT } from "./accounts";

// Who contributes most to the wiki, for the contributor badges (lib/badges.ts). Counts come from
// lib/contributors.ts.

/** Runs the wiki, so isn't counted. */
const EXCLUDED = "zimma";

export type Contributions = { edits: number; players: number; images: number };
export type AccountContributions = Contributions & { user_id: string };
export type ContributorRank = Contributions & { place: number };

const total = (c: Contributions) => c.edits + c.players + c.images;

/** Top 3 per person slug, everything counted alike. Equal totals share a place; unlisted accounts still take one. */
export function rankContributors(accounts: AccountContributions[]): Record<string, ContributorRank> {
  const people = new Map<string, Contributions>();
  for (const { user_id, edits, players, images } of accounts) {
    const who = PERSON_BY_ACCOUNT[user_id] ?? user_id;
    if (who === EXCLUDED) continue;
    const sum = people.get(who) ?? { edits: 0, players: 0, images: 0 };
    people.set(who, { edits: sum.edits + edits, players: sum.players + players, images: sum.images + images });
  }
  const totals = [...people.values()].map(total);
  return Object.fromEntries(
    [...people]
      .map(([who, c]) => [who, { ...c, place: 1 + totals.filter((t) => t > total(c)).length }] as const)
      .filter(([, rank]) => rank.place <= 3),
  );
}

/** "17 redigeringer, 68 spillere lagt til". */
export function describeContributions({ edits, players, images }: Contributions): string {
  const parts = [
    edits && `${edits} ${edits === 1 ? "redigering" : "redigeringer"}`,
    players && `${players} ${players === 1 ? "spiller" : "spillere"} lagt til`,
    images && `${images} ${images === 1 ? "bilde" : "bilder"}`,
  ];
  return parts.filter(Boolean).join(", ");
}
