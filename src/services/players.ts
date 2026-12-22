import { Q } from "../db/queries";
import type { PlayerRow } from "../db/rows";
import { sha256Hex, TOKEN_RE } from "../lib/tokens";

/** The player this token belongs to, if they are in this gameday. */
export async function playerByToken(db: D1Database, token: string, gid: string): Promise<PlayerRow | null> {
  if (!TOKEN_RE.test(token)) return null;
  const p = await db
    .prepare(Q.playerByToken)
    .bind(await sha256Hex(token))
    .first<PlayerRow>();
  return p && p.gameday_id === gid ? p : null;
}

/** Everyone who joined, removed players included, for the host's list. */
export async function listPlayers(db: D1Database, gid: string) {
  const { results } = await db
    .prepare(Q.playersOfGameday)
    .bind(gid)
    .all<Pick<PlayerRow, "id" | "nickname" | "removed_at">>();
  return results.map((p) => ({ id: p.id, nickname: p.nickname, removed: p.removed_at !== null }));
}

export async function removePlayer(db: D1Database, gid: string, playerId: string, now: number): Promise<void> {
  const res = await db.prepare(Q.removePlayer).bind(playerId, gid, now).run();
  if (res.meta.changes === 1) await db.prepare(Q.bumpVersion).bind(gid, now).run();
}
