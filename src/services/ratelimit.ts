import { Q } from "../db/queries";
import type { RateLimitRule } from "../limits";

/**
 * Sliding window: true if this attempt is within the limit (and it is recorded). One conditional
 * INSERT, so parallel requests can't all pass the check before any of them is counted.
 */
export async function allow(db: D1Database, key: string, rule: RateLimitRule, now: number): Promise<boolean> {
  const res = await db
    .prepare(Q.rateTake)
    .bind(key, now, now - rule.windowMs, rule.limit)
    .run();
  return res.meta.changes === 1;
}
