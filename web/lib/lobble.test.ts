import { describe, expect, it } from "vitest";
import {
  addDays,
  bestQuestion,
  formatCountdown,
  searchByName,
  secondsToNextPuzzle,
  shareText,
  square,
  streakFrom,
  type BestPrompt,
} from "./lobble";

describe("share text", () => {
  it("matches the plan's format", () => {
    expect(shareText({ number: 12, total: 387, max: 500, scores: [100, 85, 60, 20, 80], streak: 5 })).toBe(
      "Lobble #12 – 387/500\n🟩🟩🟨🟥🟩\n🔥 5 dager på rad\nbrawlstarsnorge.com/lobble",
    );
  });

  it("leaves out a streak of one", () => {
    expect(shareText({ number: 1, total: 0, max: 500, scores: [0], streak: 1 })).toBe(
      "Lobble #1 – 0/500\n🟥\nbrawlstarsnorge.com/lobble",
    );
  });

  it("colours squares at 80 and 40", () => {
    expect([80, 79, 40, 39].map(square).join("")).toBe("🟩🟨🟨🟥");
  });
});

describe("streaks", () => {
  it("counts back from today or yesterday", () => {
    expect(streakFrom(["2026-12-01", "2026-12-02", "2026-12-03"], "2026-12-03")).toBe(3);
    expect(streakFrom(["2026-12-01", "2026-12-02"], "2026-12-03")).toBe(2);
    expect(streakFrom(["2026-12-01"], "2026-12-03")).toBe(0);
    expect(streakFrom([], "2026-12-03")).toBe(0);
  });

  it("crosses month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(streakFrom(["2026-02-28", "2026-03-01"], "2026-03-01")).toBe(2);
  });
});

describe("countdown", () => {
  it("counts to midnight in Norway", () => {
    // 22:00 UTC in winter is 23:00 in Oslo: one hour left.
    expect(secondsToNextPuzzle(new Date("2026-12-01T22:00:00Z"))).toBe(3600);
    // 21:30 UTC in summer is 23:30 in Oslo.
    expect(secondsToNextPuzzle(new Date("2026-07-01T21:30:00Z"))).toBe(1800);
    expect(formatCountdown(4 * 3600 + 12 * 60 + 33)).toBe("4:12:33");
  });
});

describe("search", () => {
  const items = [{ name: "Mortis" }, { name: "El Primo" }, { name: "Primo Fan" }, { name: "Ørjan" }];

  it("puts names starting with the query (or a word in it) first", () => {
    expect(searchByName(items, "pri").map((i) => i.name)).toEqual(["El Primo", "Primo Fan"]);
    expect(searchByName(items, "ort").map((i) => i.name)).toEqual(["Mortis"]);
    expect(searchByName(items, "ør").map((i) => i.name)).toEqual(["Ørjan"]);
    expect(searchByName(items, "  ")).toEqual([]);
  });
});

describe("questions", () => {
  const p = (kind: "brawler" | "map" | "mode", metric: "winrate" | "sets") =>
    ({ type: "best", metric, category: { kind, key: "x", label: "X", icon: null }, min_sets: 10, options: [] }) as BestPrompt;

  it("uses the right preposition", () => {
    expect(bestQuestion(p("brawler", "winrate")).before).toBe("Hvem har best win rate med");
    expect(bestQuestion(p("map", "sets")).before).toBe("Hvem har spilt flest sett på");
    expect(bestQuestion(p("mode", "winrate")).before).toBe("Hvem har best win rate i");
  });
});
