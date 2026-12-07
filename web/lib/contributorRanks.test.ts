import { describe, expect, it } from "vitest";
import { rankContributors } from "./contributorRanks";

const ZIMMA = "bfd63d0b-8ddd-47c9-bff3-851348b4963a";
const SCARESQUAD = "599f4c29-6ea3-49c6-a492-096e7a7b4cd7";
const OBDO = "c1de67d0-a497-44e1-aad9-5ed073c87523";

const account = (user_id: string, edits: number, players = 0, images = 0) => ({ user_id, edits, players, images });

describe("rankContributors", () => {
  it("counts everything, leaves out Zimma, shares equal places and stops at 3", () => {
    const ranks = rankContributors([
      account(ZIMMA, 99),
      account("unlisted", 20),
      account(SCARESQUAD, 1, 3, 1),
      account(OBDO, 5),
      account("fourth", 1),
    ]);
    expect(Object.entries(ranks).map(([who, r]) => [who, r.place])).toEqual([
      ["unlisted", 1],
      ["scaresquad", 2],
      ["obdo", 2],
    ]);
  });
});
