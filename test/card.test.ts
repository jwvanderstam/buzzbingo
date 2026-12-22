import { describe, expect, it } from "vitest";
import { buildCard, cardFor, cardSeed, FREE, mulberry32, shuffle, WORDS_PER_CARD } from "../src/domain/card";

const pool = Array.from({ length: 60 }, (_, i) => `word${i}`);

describe("seeded card generation", () => {
  it("is deterministic for the same gameday and player", async () => {
    const a = await cardFor(pool, "gameday-aaaaaaaa", "player-1");
    const b = await cardFor(pool, "gameday-aaaaaaaa", "player-1");
    expect(a).toEqual(b);
  });

  it("differs between players and between gamedays", async () => {
    const a = await cardFor(pool, "gameday-aaaaaaaa", "player-1");
    const b = await cardFor(pool, "gameday-aaaaaaaa", "player-2");
    const c = await cardFor(pool, "gameday-bbbbbbbb", "player-1");
    expect(a).not.toEqual(b);
    expect(a).not.toEqual(c);
  });

  it("has 25 cells, FREE in the centre, 24 distinct pool words", async () => {
    const card = await cardFor(pool, "g", "p");
    expect(card).toHaveLength(25);
    expect(card[12]).toBe(FREE);
    const words = card.filter((_, i) => i !== 12);
    expect(new Set(words).size).toBe(WORDS_PER_CARD);
    for (const w of words) expect(pool).toContain(w);
  });

  it("works with exactly 24 words and rejects fewer", () => {
    expect(buildCard(pool.slice(0, 24), 1)).toHaveLength(25);
    expect(() => buildCard(pool.slice(0, 23), 1)).toThrow();
  });

  it("seed is a stable 32-bit value", async () => {
    const s = await cardSeed("abc", "def");
    expect(s).toBe(await cardSeed("abc", "def"));
    expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
  });

  it("prng and shuffle are deterministic and keep all items", () => {
    const r1 = mulberry32(42),
      r2 = mulberry32(42);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);
    const s = shuffle(pool, mulberry32(7));
    expect(s.slice().sort()).toEqual(pool.slice().sort());
    expect(s).toEqual(shuffle(pool, mulberry32(7)));
  });

  it("spreads words: every pool word appears across many cards", async () => {
    const seen = new Set<string>();
    for (let p = 0; p < 50; p++) for (const w of await cardFor(pool, "g", `p${p}`)) seen.add(w);
    expect(seen.size).toBe(pool.length + 1); // + FREE
  });
});
