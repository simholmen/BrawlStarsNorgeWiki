import { describe, expect, it } from "vitest";
import { MZ_TOURNAMENTS, mzWinnerIds, nameKey, playerHrefOf, titleCounts } from "./mzTournaments";

describe("MZ tournaments", () => {
  it("are numbered in order, oldest first", () => {
    expect(MZ_TOURNAMENTS.map((t) => t.number)).toEqual(MZ_TOURNAMENTS.map((_, i) => i + 1));
    const dates = MZ_TOURNAMENTS.map((t) => t.date);
    expect([...dates].sort()).toEqual(dates);
  });

  it("links names however they're written", () => {
    expect(nameKey("Lord|Fire")).toBe("lordfire");
    expect(playerHrefOf("Lord|Fire")).toBe("/personer/lord-fire/");
    expect(playerHrefOf("Skilpaddenub")).toBe("/spiller/20VJGQ0GJ/");
    expect(playerHrefOf("Sofie")).toBe("/spiller/8L2QR9LYC/");
    expect(playerHrefOf("Tullemafia")).toBeNull();
    expect(playerHrefOf("Denniz")).toBe(playerHrefOf("Dennis"));
    expect(playerHrefOf("Lybx")).toBe("/personer/yaarrf/");
    expect(playerHrefOf("Ådne")).toBe("/personer/yaarrf/");
  });

  it("counts the same player under two names once", () => {
    const daniel = titleCounts().find((t) => t.href === "/personer/daniel/");
    expect(daniel).toMatchObject({ name: "Daniel (Sjur)", titles: 2 });
    expect(titleCounts()[0]).toMatchObject({ name: "Erik", titles: 3 });
  });

  it("gives the badges to winners on the site", () => {
    const three = mzWinnerIds().find((t) => t.number === 3);
    expect(three).toEqual({ number: 3, year: 2023, winners: ["#2LLJYL099", "#9RPU8ULU", "#C9R2U2G2"] });
  });
});
