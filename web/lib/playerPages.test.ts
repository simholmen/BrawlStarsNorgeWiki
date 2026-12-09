import { describe, expect, it } from "vitest";
import { entryHref, plainName, playerPageHref } from "./playerPages";

describe("player page links", () => {
  it("uses the tag without #", () => {
    expect(playerPageHref("#2GY22JUR")).toBe("/spiller/2GY22JUR/");
  });

  it("strips colour codes from in-game names", () => {
    expect(plainName("<c8>VOiD</c>")).toBe("VOiD");
    expect(plainName("<cFF00FF>A</c>b")).toBe("Ab");
    expect(plainName("Lady <3")).toBe("Lady <3");
  });

  it("prefers the wiki page", () => {
    expect(entryHref({ tag: "#2GY22JUR", href: "/personer/zimma/" })).toBe("/personer/zimma/");
    expect(entryHref({ tag: "#2GY22JUR", href: null })).toBe("/spiller/2GY22JUR/");
  });
});
