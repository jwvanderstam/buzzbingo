import { describe, expect, it } from "vitest";
import { ACTIVITY_BUCKETS, computeResults, type ResultPlayer } from "../src/domain/results";

const card = (words: string[]) => {
  const c = Array.from({ length: 24 }, (_, i) => words[i] ?? `filler ${Math.random()}`);
  c.splice(12, 0, "FREE");
  return c;
};
const bits = (...cells: number[]) => cells.reduce((m, i) => m | (1 << i), 1 << 12);

describe("computeResults", () => {
  const players: ResultPlayer[] = [
    {
      id: "a",
      nickname: "Ann",
      card: card(["synergy", "pivot", "leverage"]),
      marks: bits(0, 1),
      markCount: 2,
      bingoAt: 500,
      removed: false,
    },
    {
      id: "b",
      nickname: "Ben",
      card: card(["pivot", "synergy", "leverage"]),
      marks: bits(0, 1, 2),
      markCount: 3,
      bingoAt: null,
      removed: false,
    },
    {
      id: "c",
      nickname: "Cat",
      card: card(["leverage", "synergy"]),
      marks: bits(1),
      markCount: 1,
      bingoAt: 300,
      removed: false,
    },
    { id: "x", nickname: "Gone", card: card(["leverage"]), marks: bits(0), markCount: 1, bingoAt: 100, removed: true },
  ];
  const events = [
    { playerId: "x", type: "mark" as const, word: "leverage", at: 50 },
    { playerId: "b", type: "mark" as const, word: "pivot", at: 120 },
    { playerId: "a", type: "mark" as const, word: "synergy", at: 150 },
    { playerId: "c", type: "bingo" as const, word: null, at: 300 },
    { playerId: "b", type: "unmark" as const, word: "pivot", at: 310 },
    { playerId: "b", type: "mark" as const, word: "pivot", at: 320 },
  ];
  const r = computeResults({ startedAt: 0, endedAt: 1000, players, events });

  it("ignores removed players everywhere", () => {
    expect(r.players).toBe(3);
    expect(r.leaderboard.map((p) => p.nickname)).toEqual(["Cat", "Ann", "Ben"]);
    expect(r.timeline.some((e) => "nickname" in e && e.nickname === "Gone")).toBe(false);
  });

  it("ranks words by how many players had them marked at the end", () => {
    expect(r.words[0]).toMatchObject({ word: "synergy", heardBy: 3, onCards: 3, firstAt: 150 });
    expect(r.words.map((w) => w.word).slice(0, 3)).toEqual(["synergy", "pivot", "leverage"]);
    expect(r.words.find((w) => w.word === "leverage")).toMatchObject({ heardBy: 1, onCards: 3 });
  });

  it("builds a chronological timeline with bingo places", () => {
    expect(r.timeline).toEqual([
      { kind: "start", at: 0 },
      { kind: "first-mark", at: 120, nickname: "Ben", word: "pivot" },
      { kind: "bingo", at: 300, nickname: "Cat", place: 1 },
      { kind: "bingo", at: 500, nickname: "Ann", place: 2 },
      { kind: "end", at: 1000 },
    ]);
  });

  it("buckets mark events between first and last tap", () => {
    expect(r.activity.from).toBe(120);
    expect(r.activity.to).toBe(320);
    expect(r.activity.buckets).toHaveLength(ACTIVITY_BUCKETS);
    expect(r.activity.buckets.reduce((a, b) => a + b, 0)).toBe(3);
    expect(r.activity.buckets[0]).toBe(1);
    expect(r.activity.buckets[ACTIVITY_BUCKETS - 1]).toBe(1);
  });

  it("handles a game where nobody tapped", () => {
    const empty = computeResults({ startedAt: 0, endedAt: 10, players: [], events: [] });
    expect(empty.words).toEqual([]);
    expect(empty.activity.buckets).toEqual([]);
    expect(empty.timeline.map((e) => e.kind)).toEqual(["start", "end"]);
  });
});
