import { describe, expect, it } from "vitest";
import { searchMembers, tagInQuery, type Member } from "./whoIsIn";

const member = (tag: string, name: string, over: Partial<Member> = {}): Member => ({
  tag,
  name,
  href: "/",
  inGameName: null,
  iconId: null,
  nicknames: [],
  ranked: false,
  minis: [],
  ...over,
});

const members = [
  member("#2GY22JUR", "Zimma", { inGameName: "VOiD Zimma", minis: [{ tag: "#8Q0YGP8P", name: "Liten" }] }),
  member("#VRJ2R8G2", "Al3x", { nicknames: ["Alex 2"] }),
];
const found = (q: string) => searchMembers(members, q).map((m) => m.name);

describe("searchMembers", () => {
  it("finds by name, in-game name and nickname, ignoring case and spaces", () => {
    expect(found("zimma")).toEqual(["Zimma"]);
    expect(found("voidz")).toEqual(["Zimma"]);
    expect(found("alex2")).toEqual(["Al3x"]);
  });

  it("finds by tag, with or without #, with O for 0, and through a mini", () => {
    expect(found("#2gy22jur")).toEqual(["Zimma"]);
    expect(found("rj2r8")).toEqual(["Al3x"]);
    expect(found("#8QOYGP8P")).toEqual(["Zimma"]);
    expect(found("liten")).toEqual(["Zimma"]);
  });

  it("lists everyone without a query, and nobody on a miss", () => {
    expect(found(" ")).toHaveLength(2);
    expect(found("#")).toHaveLength(2);
    expect(found("ukjent")).toEqual([]);
    expect(found("#PPPPPP")).toEqual([]);
  });
});

describe("tagInQuery", () => {
  it("tells a tag from a name", () => {
    expect(tagInQuery("#2gy22jur")).toBe("#2GY22JUR");
    expect(tagInQuery("2GY22JUR")).toBe("#2GY22JUR");
    expect(tagInQuery("Ola")).toBeNull();
    expect(tagInQuery("Guy")).toBeNull();
    expect(tagInQuery("Zimma 2")).toBeNull();
  });
});
