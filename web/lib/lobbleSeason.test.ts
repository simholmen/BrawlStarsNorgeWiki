import { describe, expect, it } from "vitest";
import { seasonGreeting, seasonOf } from "./lobbleSeason";

describe("seasonOf", () => {
  it("is Christmas on 23-25 December in Norway", () => {
    expect(seasonOf(new Date("2026-12-22T22:59:00Z"))).toBe(null); // 23:59 on the 22nd in Oslo
    expect(seasonOf(new Date("2026-12-22T23:00:00Z"))).toBe("jul"); // midnight: the 23rd
    expect(seasonOf(new Date("2026-12-25T22:59:00Z"))).toBe("jul");
    expect(seasonOf(new Date("2026-12-25T23:00:00Z"))).toBe(null); // the 26th
  });
  it("is New Year on 31 December and 1 January in Norway", () => {
    expect(seasonOf(new Date("2026-12-30T22:59:00Z"))).toBe(null);
    expect(seasonOf(new Date("2026-12-30T23:00:00Z"))).toBe("nyttar");
    expect(seasonOf(new Date("2027-01-01T22:59:00Z"))).toBe("nyttar");
    expect(seasonOf(new Date("2027-01-01T23:00:00Z"))).toBe(null); // 2 January
  });
  it("can be forced on or off", () => {
    expect(seasonOf(new Date("2026-07-01T12:00:00Z"), "jul")).toBe("jul");
    expect(seasonOf(new Date("2026-07-01T12:00:00Z"), "nyttar")).toBe("nyttar");
    expect(seasonOf(new Date("2026-12-24T12:00:00Z"), "av")).toBe(null);
    expect(seasonOf(new Date("2026-12-24T12:00:00Z"), "noe annet")).toBe("jul");
  });
});

describe("seasonGreeting", () => {
  it("names the day", () => {
    expect(seasonGreeting("jul", new Date("2026-12-23T12:00:00Z"))).toBe("Lille julaften");
    expect(seasonGreeting("jul", new Date("2026-12-24T12:00:00Z"))).toBe("God jul!");
    expect(seasonGreeting("jul", new Date("2026-12-25T12:00:00Z"))).toBe("1. juledag");
    expect(seasonGreeting("nyttar", new Date("2026-12-31T12:00:00Z"))).toBe("Godt nyttår!");
    expect(seasonGreeting("nyttar", new Date("2027-01-01T12:00:00Z"))).toBe("Godt nytt år!");
  });
  it("uses the season's own greeting when forced on another day", () => {
    expect(seasonGreeting("nyttar", new Date("2026-12-24T12:00:00Z"))).toBe("Godt nyttår!");
    expect(seasonGreeting("jul", new Date("2026-07-01T12:00:00Z"))).toBe("God jul!");
  });
});
