import { describe, expect, it } from "vitest";
import { buildNameLinks, formatEntries, linkOf, parseEntries, regulars, reigns } from "./leaderboardHistory";

const links = buildNameLinks([
  { href: "/personer/zimma/", names: ["Zimma"], tag: "#2GY22JUR" },
  { href: "/personer/lobb/", names: ["Lobb"] },
  { href: "/personer/theo/", names: ["Theo"] },
  { href: "/spiller/2P2G8J2UC/", names: ["theo"] },
]);

describe("parseEntries", () => {
  it("reads place, name, trophies and club", () => {
    expect(parseEntries("1 Zimma, 328, Alt for Norge\n\n2. Baan, 327\nMZ | Lobb, 62 474, Midnight Zephyr #PQ8QYL2R0")).toEqual([
      { rank: 1, name: "Zimma", trophies: 328, club: "Alt for Norge" },
      { rank: 2, name: "Baan", trophies: 327 },
      { rank: 3, name: "MZ | Lobb", trophies: 62474, club: "Midnight Zephyr", tag: "#PQ8QYL2R0" },
    ]);
  });

  it("goes back and forth through text", () => {
    const text = "1 Zimma, 328, Alt for Norge\n2 Baan, 327\n3 Mia, , NOR";
    expect(parseEntries(formatEntries(parseEntries(text)))).toEqual(parseEntries(text));
  });
});

describe("linking names", () => {
  it("links by name, after a club prefix, and by tag", () => {
    expect(linkOf({ name: "zimma" }, links)).toBe("/personer/zimma/");
    expect(linkOf({ name: "MZ | Lobb" }, links)).toBe("/personer/lobb/");
    expect(linkOf({ name: "Someone", tag: "#2gy22jur" }, links)).toBe("/personer/zimma/");
  });

  it("leaves a name two players share unlinked", () => {
    expect(linkOf({ name: "Theo" }, links)).toBeNull();
  });
});

describe("history", () => {
  const shots = [
    { date: "2023-08-05", entries: [{ rank: 1, name: "MZ | Lobb", trophies: 62474 }, { rank: 2, name: "Zimma" }] },
    { date: "2017-06-16", entries: [{ rank: 1, name: "Zimma", trophies: 328 }] },
    { date: "2023-09-01", entries: [{ rank: 1, name: "Lobb", trophies: 63000 }, { rank: 5, name: "Zimma" }] },
  ];

  it("has one reign per #1 in a row, oldest first", () => {
    expect(reigns(shots, links, "2026-12-10")).toEqual([
      { name: "Zimma", href: "/personer/zimma/", from: "2017-06-16", until: "2017-06-16", end: "2023-08-05", shots: 1, trophies: 328 },
      { name: "MZ | Lobb", href: "/personer/lobb/", from: "2023-08-05", until: "2023-09-01", end: "2026-12-10", shots: 2, trophies: 63000 },
    ]);
  });

  it("finds the players who keep showing up", () => {
    expect(regulars(shots, links)).toEqual([
      { name: "Zimma", href: "/personer/zimma/", count: 3, best: 1, years: ["2017", "2023"] },
      { name: "Lobb", href: "/personer/lobb/", count: 2, best: 1, years: ["2023"] },
    ]);
  });
});
