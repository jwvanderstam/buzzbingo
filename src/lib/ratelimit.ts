import { Q } from "../db";

/** Sliding window: how many events for `key` in the last `windowMs` (counting stops at `limit`). */
export async function recentCount(db: D1Database, key: string, windowMs: number, limit: number, now: number) {
  const row = await db.prepare(Q.rateCount).bind(key, now - windowMs, limit).first<{ n: number }>();
  return row?.n ?? 0;
}

export const recordStmt = (db: D1Database, key: string, now: number) => db.prepare(Q.rateInsert).bind(key, now);

/** Count-then-record: true if this attempt is within the limit (and it is recorded). */
export async function allow(db: D1Database, key: string, limit: number, windowMs: number, now: number) {
  if ((await recentCount(db, key, windowMs, limit, now)) >= limit) return false;
  await recordStmt(db, key, now).run();
  return true;
}

export const LIMITS = {
  create: { limit: 10, windowMs: 60 * 60 * 1000 },
  wrongCode: { limit: 5, windowMs: 10 * 60 * 1000 },
  word: { limit: 5, windowMs: 10 * 60 * 1000 },
  adminLogin: { limit: 10, windowMs: 10 * 60 * 1000 },
  codeLockTotal: 100,
} as const;
