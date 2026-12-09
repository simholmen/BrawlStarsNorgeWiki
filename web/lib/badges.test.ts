import { describe, expect, it } from "vitest";
import { badgeKey, badgesFor, rankFromPlacings, tournamentBadges } from "./badges";
import type { Placing } from "./toplistSearch";
import { formatNumber, type CategoryKey } from "./toplistsBuild";

const placing = (key: CategoryKey, value: number, place = 50): Placing => ({
  key,
  title: key,
  place,
  of: 300,
  entry: { tag: "#A", name: "A", inGameName: null, href: null, club: null, value, detail: null, rankIcon: null },
});

describe("badgesFor", () => {
  it("gives hand-kept badges by tag too", () => {
    expect(badgesFor(["#PQ8QYL2R0"], [], null).map((b) => b.title)).toEqual([`Først til ${formatNumber(150_000)} trofeer`]);
    expect(badgesFor(["erik", "#ANY"], [], null).map((b) => b.chip)).toEqual(["#1", "#4", "#7"]);
  });

  it("gives a player without a wiki page their number badges, but no events", () => {
    const badges = badgesFor([], [placing("wins3v3", 26_000)], { label: "Masters I", tier: "Masters" });
    expect(badges.map((b) => b.id)).toEqual(["rank", "wins3v3"]);
  });

  it("gives tournament wins by page", () => {
    expect(badgesFor(["erik"], [], null).map((b) => b.chip)).toEqual(["#1", "#4", "#7"]);
    expect(badgesFor(["ukjent"], [], null)).toEqual([]);
  });

  it("gives only the highest step reached, best tier first", () => {
    const badges = badgesFor(["ukjent"], [placing("wins3v3", 26_000), placing("winStreak", 250), placing("fame", 49_999)], null);
    expect(badges.map((b) => [b.id, b.tier])).toEqual([["winStreak", "diamond"], ["wins3v3", "silver"]]);
    expect(badges[1].href).toBe("/topplister/?spiller=A#3v3-seire");
  });

  it("needs a full 100 for the top maxed badge", () => {
    expect(badgesFor(["ukjent"], [placing("maxed", 99.99)], null)[0].tier).toBe("gold");
    expect(badgesFor(["ukjent"], [placing("maxed", 100)], null)[0].title).toBe("Helt maxet");
  });

  it("gives top 3 places, but not for a shared place with 0", () => {
    expect(badgesFor(["ukjent"], [placing("experience", 9, 2)], null).map((b) => b.tier)).toEqual(["silver"]);
    expect(badgesFor(["ukjent"], [placing("prestige3", 0, 1)], null)).toEqual([]);
  });

  it("gives one badge per tournament tier", () => {
    const badges = tournamentBadges([{ tier: "C", name: "X" }, { tier: "A", name: "Y 2019" }, { tier: "A", name: "Z 2020", page: "Z" }]);
    expect(badges.map((b) => [b.title, b.description, b.tier])).toEqual([
      ["A-tier turnering", "Spilte 2 A-tier turneringer", "gold"],
      ["C-tier turnering", "Spilte X", "bronze"],
    ]);
    expect(badges[0].links?.map((l) => l.href)).toEqual([undefined, "https://liquipedia.net/brawlstars/Z"]);
  });

  it("gives contributors a badge", () => {
    expect(badgesFor(["ukjent"], [], null, { place: 3, edits: 1, players: 2, images: 0 })[0]).toMatchObject({
      tier: "bronze",
      description: "1 redigering, 2 spillere lagt til",
    });
  });

  it("gives the highest Power League rank", () => {
    expect(badgesFor(["groven"], [], null).find((b) => b.chip === "PL")).toMatchObject({
      title: "Masters i Power League",
      tier: "diamond",
    });
  });

  it("has a rank badge from Mythic up", () => {
    expect(badgesFor(["ukjent"], [], { label: "Masters I", tier: "Masters" })[0].tier).toBe("gold");
    expect(badgesFor(["ukjent"], [], { label: "Diamond I", tier: "Diamond" })).toEqual([]);
  });
});

describe("rankFromPlacings", () => {
  const ranked = (rankIcon: string | null, detail: string | null): Placing => ({
    ...placing("ranked", 9000),
    entry: { ...placing("ranked", 9000).entry, rankIcon, detail },
  });

  it("reads the rank from the ranked list", () => {
    expect(rankFromPlacings([ranked("masters", "Masters I")])).toEqual({ label: "Masters I", tier: "Masters" });
    expect(rankFromPlacings([ranked("legendary", "Legendary III · justert fra 7 600")])).toEqual({
      label: "Legendary III",
      tier: "Legendary",
    });
  });

  it("is null without a rank", () => {
    expect(rankFromPlacings([])).toBeNull();
    expect(rankFromPlacings([ranked(null, null)])).toBeNull();
  });
});

describe("badgeKey", () => {
  it("uses the tag, else the wiki page", () => {
    expect(badgeKey("#2GY22JUR", "zimma")).toBe("#2GY22JUR");
    expect(badgeKey(null, "zimma")).toBe("wiki:zimma");
  });
});
