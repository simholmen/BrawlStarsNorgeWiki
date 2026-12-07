import { placesOf } from "./toplistTotal";
import type { Toplist, ToplistEntry } from "./toplistsBuild";

// A player's place in every list: "Finn spiller" on /topplister/, and person pages.

export type Placing = { key: Toplist["key"]; title: string; place: number; of: number; entry: ToplistEntry };
export type FoundPlayer = { entry: ToplistEntry; placings: Placing[] };

const fold = (text: string) => text.toLocaleLowerCase("nb").trim();

/** 0 = the name itself, 1 = starts with it, 2 = contains it, null = no match. */
function matchRank(entry: ToplistEntry, q: string): number | null {
  const names = [entry.name, entry.inGameName ?? ""].map(fold);
  if (names.includes(q) || fold(entry.tag) === q) return 0;
  if (names.some((n) => n.startsWith(q))) return 1;
  return [...names, fold(entry.tag)].some((n) => n.includes(q)) ? 2 : null;
}

/** Best matches first (name, in-game name or tag). */
export function findPlayers(lists: Toplist[], query: string): FoundPlayer[] {
  const q = fold(query);
  if (!q) return [];
  const found = new Map<string, FoundPlayer & { rank: number }>();
  for (const { key, title, entries } of lists) {
    const places = placesOf(entries);
    entries.forEach((entry, i) => {
      const rank = matchRank(entry, q);
      if (rank === null) return;
      let player = found.get(entry.tag);
      if (!player) found.set(entry.tag, (player = { entry, placings: [], rank }));
      player.placings.push({ key, title, place: places[i], of: entries.length, entry });
    });
  }
  return [...found.values()]
    .sort((a, b) => a.rank - b.rank || a.entry.name.localeCompare(b.entry.name, "nb"))
    .map(({ entry, placings }) => ({ entry, placings }));
}

/** One player's place in each list they're on. */
export function findPlacings(lists: Toplist[], tag: string): Placing[] {
  return lists.flatMap(({ key, title, entries }) => {
    const i = entries.findIndex((e) => e.tag === tag);
    return i < 0 ? [] : [{ key, title, place: placesOf(entries)[i], of: entries.length, entry: entries[i] }];
  });
}
