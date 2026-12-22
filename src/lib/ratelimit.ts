import { Q } from "../db";

/**
 * Sliding window: true if this attempt is within the limit (and it is recorded). One conditional
 * INSERT, so parallel requests can't all pass the check before any of them is counted.
 */
export async function allow(db: D1Database, key: string, limit: number, windowMs: number, now: number) {
  const res = await db.prepare(Q.rateTake).bind(key, now, now - windowMs, limit).run();
  return res.meta.changes === 1;
}

export const LIMITS = {
  create: { limit: 10, windowMs: 60 * 60 * 1000 },
  wrongCode: { limit: 5, windowMs: 10 * 60 * 1000 },
  word: { limit: 5, windowMs: 10 * 60 * 1000 },
  adminLogin: { limit: 10, windowMs: 10 * 60 * 1000 },
} as const;
