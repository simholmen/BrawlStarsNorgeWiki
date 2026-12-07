import { describe, expect, it } from "vitest";
import { lobbleBadges } from "./lobbleBadges";

describe("lobbleBadges", () => {
  it("gives months won, #1 days and points", () => {
    const badges = lobbleBadges({
      points: 12_000,
      wins: 1,
      months: [
        { month: "2026-12", points: 9_000 },
        { month: "2027-01", points: 8_000 },
      ],
    });
    expect(badges.map((b) => [b.title, b.tier, b.chip])).toEqual([
      ["Lobble-vinner januar 2027", "event", "JAN"],
      ["Lobble-vinner desember 2026", "event", "DES"],
      ["1 førsteplass", "bronze", "#1"],
      ["12 000 Lobble-poeng", "silver", undefined],
    ]);
  });

  it("gives nothing before the first step", () => {
    expect(lobbleBadges({ points: 999, wins: 0, months: [] })).toEqual([]);
  });
});
