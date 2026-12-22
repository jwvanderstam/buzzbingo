import { Q } from "../db/queries";
import { RETENTION } from "../limits";

/** Daily housekeeping. Correctness never depends on this running. */
export async function purge(db: D1Database, now: number): Promise<void> {
  await db.batch([
    db.prepare(Q.purgeGamedays).bind(now - RETENTION.gamedaysMs),
    db.prepare(Q.forgetSubmitters).bind(now - RETENTION.gamedaysMs),
    db.prepare(Q.purgeRate).bind(now - RETENTION.rateEventsMs),
    db.prepare(Q.purgeAdminSessions).bind(now),
  ]);
}
