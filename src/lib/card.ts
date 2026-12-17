import { CELLS, FREE_INDEX } from "./bingo";

export const FREE = "FREE";
export const WORDS_PER_CARD = CELLS - 1;

/** Seed = first 32 bits of SHA-256(gamedayId + playerId). */
export async function cardSeed(gamedayId: string, playerId: string): Promise<number> {
  const data = new TextEncoder().encode(gamedayId + playerId);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return ((digest[0]! << 24) | (digest[1]! << 16) | (digest[2]! << 8) | digest[3]!) >>> 0;
}

/** mulberry32: tiny deterministic PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates on a copy. */
export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** 25 cells: 24 words from the pool plus FREE in the centre. */
export function buildCard(pool: readonly string[], seed: number): string[] {
  if (pool.length < WORDS_PER_CARD) throw new Error(`pool needs at least ${WORDS_PER_CARD} words`);
  const words = shuffle(pool, mulberry32(seed)).slice(0, WORDS_PER_CARD);
  words.splice(FREE_INDEX, 0, FREE);
  return words;
}

export async function cardFor(pool: readonly string[], gamedayId: string, playerId: string): Promise<string[]> {
  return buildCard(pool, await cardSeed(gamedayId, playerId));
}
