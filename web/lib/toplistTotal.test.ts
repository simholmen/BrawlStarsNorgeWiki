import { describe, expect, it } from "vitest";
import { placesOf, totalList } from "./toplistTotal";
import type { Toplist, ToplistEntry } from "./toplistsBuild";

const entry = (name: string, value: number, miniOf: string | null = null): ToplistEntry => ({
  tag: `#${name}`,
  name,
  inGameName: null,
  href: null,
  club: null,
  value,
  detail: null,
  rankIcon: null,
  miniOf,
});
const list = (key: Toplist["key"], entries: ToplistEntry[]): Toplist => ({ key, title: key, unit: "", entries });

describe("placesOf", () => {
  it("shares a place between equal values", () => {
    expect(placesOf([9, 5, 5, 2].map((v, i) => entry(String(i), v)))).toEqual([1, 2, 2, 4]);
  });
});

describe("totalList", () => {
  it("adds up places, lowest first, with the place after the last for a missing list", () => {
    const total = totalList([
      list("trophies", [entry("A", 30), entry("B", 20), entry("C", 20)]),
      list("prestige3", [entry("B", 4)]),
    ]);
    // A: 1 + 2, B: 2 + 1, C: 2 + 2
    expect(total.entries.map((e) => [e.name, e.value])).toEqual([["A", 3], ["B", 3], ["C", 4]]);
    expect(total.entries[2].places?.map((p) => p.place)).toEqual([2, 2]);
    expect(placesOf(total.entries)).toEqual([1, 1, 3]);
  });

  it("gives minis no total", () => {
    expect(totalList([list("fame", [entry("Mini", 9, "A"), entry("A", 5)])]).entries.map((e) => e.name)).toEqual(["A"]);
  });
});
