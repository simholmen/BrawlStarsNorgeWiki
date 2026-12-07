import { describe, expect, it } from "vitest";
import { countBy, PERSON_PAGES, placeOf, RECORDS, searchRecords, sortRecords } from "./brawlerTrophies";

describe("brawlerTrophies", () => {
  it("lists each brawler once, and only links names that are used", () => {
    expect(new Set(RECORDS.map((r) => r.id)).size).toBe(RECORDS.length);
    const names = new Set(RECORDS.flatMap((r) => [r.first, r.holder]));
    expect(Object.keys(PERSON_PAGES).filter((n) => !names.has(n))).toEqual([]);
  });

  it("gives equal trophies the same place", () => {
    const [a, b, c] = [1300, 1300, 1200].map((trophies, id) => ({ ...RECORDS[0], id, trophies }));
    expect([a, b, c].map((r) => placeOf(r, [a, b, c]))).toEqual([1, 1, 3]);
  });

  it("keeps brawlers without a rank 35 last both ways", () => {
    for (const descending of [true, false]) {
      const sorted = sortRecords(RECORDS, "first", descending);
      const firstEmpty = sorted.findIndex((r) => r.first === null);
      expect(sorted.slice(firstEmpty).every((r) => r.first === null)).toBe(true);
    }
  });

  it("searches brawlers and players, and counts per player", () => {
    expect(searchRecords(RECORDS, " mandy ").map((r) => r.brawler)).toEqual(["Mandy"]);
    expect(searchRecords(RECORDS, "angus").map((r) => r.brawler)).toEqual(["Larry & Lawrie"]);
    expect(countBy(RECORDS, "first").reduce((n, p) => n + p.count, 0)).toBe(RECORDS.filter((r) => r.first).length);
  });
});
