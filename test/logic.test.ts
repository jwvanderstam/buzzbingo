import { describe, expect, it } from "vitest";
import { collapse, normKey } from "../src/lib/normalize";
import { rankPlayers } from "../src/lib/rank";
import { GAMEDAY_MS, isActive } from "../src/lib/clock";

describe("normalize", () => {
  it("trims, collapses whitespace and lowercases the key", () => {
    expect(collapse("  Move   the\tneedle ")).toBe("Move the needle");
    expect(normKey("  MOVE the  Needle")).toBe("move the needle");
  });
});

describe("expiry", () => {
  const created = 1_000_000;
  const g = { ends_at: created + GAMEDAY_MS, ended_at: null };
  it("is active until exactly 24h after creation", () => {
    expect(isActive(g, created)).toBe(true);
    expect(isActive(g, created + GAMEDAY_MS - 1)).toBe(true);
    expect(isActive(g, created + GAMEDAY_MS)).toBe(false);
  });
  it("is inactive once ended early", () => {
    expect(isActive({ ...g, ended_at: created + 5 }, created + 10)).toBe(false);
  });
});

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
