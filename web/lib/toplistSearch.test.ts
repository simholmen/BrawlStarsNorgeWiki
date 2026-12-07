import { describe, expect, it } from "vitest";
import { findPlacings, findPlayers } from "./toplistSearch";
import type { Toplist, ToplistEntry } from "./toplistsBuild";

const entry = (name: string, tag: string, value: number, inGameName: string | null = null): ToplistEntry => ({
  tag,
  name,
  inGameName,
  href: null,
  club: null,
  value,
  detail: null,
  rankIcon: null,
});
const jo = entry("JO", "#AAA", 1);
const joss = entry("Joss", "#BBB", 2, "MZ|Joss");
const major = entry("Major", "#CCC", 3);
const lists: Toplist[] = [
  { key: "trophies", title: "Trofeer", unit: "", entries: [major, joss, jo] },
  { key: "fame", title: "Fame", unit: "", entries: [joss] },
];

describe("findPlacings", () => {
  it("gives one player's place in the lists they're on", () => {
    expect(findPlacings(lists, "#AAA").map((p) => [p.key, p.place])).toEqual([["trophies", 3]]);
  });
});

describe("findPlayers", () => {
  it("puts the exact name first, then names starting with the search", () => {
    expect(findPlayers(lists, " jo ").map((p) => p.entry.name)).toEqual(["JO", "Joss", "Major"]);
  });

  it("gives the place in each list the player is on", () => {
    const [player] = findPlayers(lists, "mz|joss");
    expect(player.placings.map((p) => [p.key, p.place, p.of])).toEqual([
      ["trophies", 2, 3],
      ["fame", 1, 1],
    ]);
  });

  it("finds tags, and nothing for an empty search", () => {
    expect(findPlayers(lists, "#ccc").map((p) => p.entry.name)).toEqual(["Major"]);
    expect(findPlayers(lists, "  ")).toEqual([]);
  });
});
