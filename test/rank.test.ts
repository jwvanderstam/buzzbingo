import { describe, expect, it } from "vitest";
import { rankPlayers } from "../src/domain/rank";

describe("leaderboard ranking", () => {
  it("ranks by bingo time, then mark count, no-bingo last", () => {
    const r = rankPlayers([
      { id: "a", nickname: "a", markCount: 20, bingoAt: null },
      { id: "b", nickname: "b", markCount: 5, bingoAt: 200 },
      { id: "c", nickname: "c", markCount: 9, bingoAt: 100 },
      { id: "d", nickname: "d", markCount: 3, bingoAt: null },
      { id: "e", nickname: "e", markCount: 7, bingoAt: 200 },
    ]);
    expect(r.map((p) => p.id)).toEqual(["c", "e", "b", "a", "d"]);
  });
});
