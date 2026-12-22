import { describe, expect, it } from "vitest";
import { rankForElo } from "./rankFloors";

describe("rankForElo", () => {
  it("names the rank an elo is in", () => {
    expect(rankForElo(7400)).toEqual({ label: "Legendary II", icon: "legendary" });
    expect(rankForElo(7500)).toEqual({ label: "Legendary III", icon: "legendary" });
    expect(rankForElo(3500)).toEqual({ label: "Diamond II", icon: "diamond" });
    expect(rankForElo(8249)).toEqual({ label: "Legendary III", icon: "legendary" });
    expect(rankForElo(10300)).toEqual({ label: "Masters III", icon: "masters" });
    expect(rankForElo(12000)).toEqual({ label: "Pro", icon: "pro" });
  });
  it("says nothing below Diamond", () => {
    expect(rankForElo(2999)).toBeNull();
  });
});
