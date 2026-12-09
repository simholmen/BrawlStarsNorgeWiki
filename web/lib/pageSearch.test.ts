import { describe, expect, it } from "vitest";
import type { PageEntry } from "./pageIndex";
import { searchPages } from "./pageSearch";

const pages: PageEntry[] = [
  { name: "Zimma", href: "/personer/zimma/", kind: "person", also: ["zimma™", "2GY22JUR"] },
  { name: "Lady Poof", href: "/spiller/QC9GU8PJY/", kind: "spiller", also: ["ℓ𝓪𝓭𝔂", "QC9GU8PJY"] },
  { name: "Topplister", href: "/topplister/", kind: "side" },
];

const names = (q: string) => searchPages(pages, q).map((p) => p.name);

describe("searchPages", () => {
  it("finds by name, start first", () => {
    expect(names("poof")).toEqual(["Lady Poof"]);
    expect(names("t")).toEqual(["Topplister"]);
  });

  it("finds players by tag, with or without #", () => {
    expect(names("#qc9gu")).toEqual(["Lady Poof"]);
    expect(names("2gy22jur")).toEqual(["Zimma"]);
  });

  it("puts name matches before other names", () => {
    const list: PageEntry[] = [
      { name: "Erik", href: "/a/", kind: "spiller", also: ["lobb fan"] },
      { name: "Lobb", href: "/b/", kind: "person" },
    ];
    expect(searchPages(list, "lobb").map((p) => p.name)).toEqual(["Lobb", "Erik"]);
  });
});

describe("searchPages, other names", () => {
  it("ignores spaces in nicknames", () => {
    const list: PageEntry[] = [{ name: "Al3x", href: "/spiller/VRJ2R8G2/", kind: "spiller", also: ["Alex 2", "VRJ2R8G2"] }];
    expect(searchPages(list, "alex2").map((p) => p.name)).toEqual(["Al3x"]);
    expect(searchPages(list, "alex 2").map((p) => p.name)).toEqual(["Al3x"]);
  });
});
