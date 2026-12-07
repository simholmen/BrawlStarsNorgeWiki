import type { Toplist, ToplistEntry, TotalPlace } from "./toplistsBuild";

// Places on /topplister/, and the "Totalt" list made from them.

/** Each row's place in a sorted list. The same value is the same place: 1, 2, 2, 4. */
export function placesOf(entries: ToplistEntry[]): number[] {
  const places: number[] = [];
  entries.forEach((e, i) => places.push(i > 0 && e.value === entries[i - 1].value ? places[i - 1] : i + 1));
  return places;
}

const average = new Intl.NumberFormat("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * "Totalt": every player's places added up, lowest first. A player who isn't on a list (no Prestige
 * 3, say) gets the place after its last one. Minis have no total of their own: they're missing from
 * the lists where their numbers go to the main account.
 */
export function totalList(lists: Toplist[]): Toplist {
  const players = new Map<string, ToplistEntry>();
  const placed = lists.map(({ key, title, entries }) => {
    const places = placesOf(entries);
    for (const e of entries) if (!e.miniOf && !players.has(e.tag)) players.set(e.tag, e);
    return { key, title, last: entries.length + 1, byTag: new Map(entries.map((e, i) => [e.tag, places[i]])) };
  });
  const entries = [...players.values()].map(({ tag, name, inGameName, href, club }): ToplistEntry => {
    const places: TotalPlace[] = placed.map((l) => ({ key: l.key, title: l.title, place: l.byTag.get(tag) ?? l.last }));
    const value = places.reduce((sum, p) => sum + p.place, 0);
    const detail = `snitt ${average.format(value / places.length)}`;
    return { tag, name, inGameName, href, club, value, detail, rankIcon: null, places };
  });
  entries.sort((a, b) => a.value - b.value || a.name.localeCompare(b.name, "nb"));
  return { key: "total", title: "Totalt", unit: "poeng", entries };
}
