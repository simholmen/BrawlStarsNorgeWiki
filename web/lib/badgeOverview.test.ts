import { describe, expect, it } from "vitest";
import { badgeCounts, badgeOverview } from "./badgeOverview";
import { badgesFor, tournamentBadges } from "./badges";
import { lobbleBadges } from "./lobbleBadges";
import type { Placing } from "./toplistSearch";
import type { CategoryKey } from "./toplistsBuild";

const placing = (key: CategoryKey, value: number, place = 50): Placing => ({
  key,
  title: key,
  place,
  of: 300,
  entry: { tag: "#A", name: "A", inGameName: null, href: null, club: null, value, detail: null, rankIcon: null },
});

describe("badgeOverview", () => {
  it("counts a level for everyone who has reached it, and says what's missing", () => {
    const placings = [placing("wins3v3", 26_000)];
    const own = badgesFor(["a"], placings, null);
    const other = badgesFor(["b"], [placing("wins3v3", 60_000)], null);
    const item = badgeOverview(own, badgeCounts([own, other]), placings).find((i) => i.id === "wins3v3")!;
    expect(item.levels.map((l) => [l.count, l.has])).toEqual([[2, true], [2, true], [1, false], [1, false]]);
    expect(item.status).toBe("Har 26 000. Mangler 14 000 til gull.");
    expect(item.tier).toBe("silver");
  });

  it("doesn't round an almost maxed account up", () => {
    const item = badgeOverview([], {}, [placing("maxed", 99.99)]).find((i) => i.id === "maxed")!;
    expect(item.status).toBe("Har 99,9 %. Mangler 0,1 % til diamant.");
  });

  it("only marks the place someone has", () => {
    const own = badgesFor(["a"], [placing("fame", 1, 2)], null);
    const item = badgeOverview(own, badgeCounts([own]), []).find((i) => i.id === "place")!;
    expect(item.levels.map((l) => l.has)).toEqual([false, true, false]);
  });

  it("has every kind of badge", () => {
    const all = [
      ...["zimma", "cursed", "erik", "jo", "joss", "daniel", "mantas", "yaarrf", "lobb"].flatMap((slug) =>
        badgesFor([slug], [placing("trophies", 200_000, 1)], { label: "Pro", tier: "Pro" }, { place: 1, edits: 1, players: 0, images: 0 }),
      ),
      ...tournamentBadges([{ tier: "B", name: "X" }]),
      ...lobbleBadges({ points: 100_000, wins: 50, months: [{ month: "2026-12", points: 1 }] }),
    ];
    for (const badge of all) {
      expect(badgeOverview([badge], {}, []).filter((i) => i.has), badge.id).toHaveLength(1);
    }
  });
});
