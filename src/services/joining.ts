import { isUniqueViolation } from "../db/errors";
import { Q } from "../db/queries";
import type { GamedayRow } from "../db/rows";
import { cardFor } from "../domain/card";
import { collapse, normKey } from "../domain/normalize";
import { newId, newToken, sha256Hex } from "../lib/tokens";
import { CODE_LOCK_TOTAL, MAX_PLAYERS, type RateLimitRule } from "../limits";
import { GameError } from "./errors";
import { assertActive } from "./gamedays";

export type CodeResult = "ok" | "wrong" | "limited" | "locked";

export const isCodeLocked = (g: Pick<GamedayRow, "failed_code_attempts">) => g.failed_code_attempts >= CODE_LOCK_TOTAL;

/**
 * Judge a join code and count it if it is wrong, in one transaction: the three statements must stay
 * in this one batch, in this order. A guess that is over the per-network limit or arrives after the
 * lock is refused without saying whether it was right.
 */
export async function checkJoinCode(
  db: D1Database,
  gid: string,
  code: string,
  key: string,
  rule: RateLimitRule,
  now: number,
): Promise<CodeResult> {
  const args = [gid, code, key, now - rule.windowMs, rule.limit];
  const [verdict] = await db.batch<{ ok: number; failed: number; recent: number }>([
    db.prepare(Q.codeVerdict).bind(...args),
    db.prepare(Q.countWrongCode).bind(...args),
    db.prepare(Q.recordWrongCode).bind(...args, now),
  ]);
  const v = verdict!.results[0];
  if (!v || v.failed >= CODE_LOCK_TOTAL) return "locked";
  if (v.recent >= rule.limit) return "limited";
  return v.ok ? "ok" : "wrong";
}

const nicknameTaken = () =>
  new GameError("nickname_taken", "That nickname is taken in this gameday. Pick another one.");

export async function joinGameday(db: D1Database, g: GamedayRow, nicknameInput: string, now: number) {
  const nickname = collapse(nicknameInput);
  const norm = normKey(nickname);
  if (await db.prepare(Q.nicknameTaken).bind(g.id, norm).first()) throw nicknameTaken();
  const id = newId();
  const token = newToken();
  const card = await cardFor(JSON.parse(g.pool_snapshot_json) as string[], g.id, id);
  let inserted: boolean;
  try {
    // One transaction: a refused join must not bump the version and make every player refetch.
    const [ins] = await db.batch([
      db.prepare(Q.insertPlayer).bind(id, g.id, nickname, norm, await sha256Hex(token), JSON.stringify(card), now),
      db.prepare(Q.bumpVersionIfJoined).bind(g.id, id),
    ]);
    inserted = ins!.meta.changes === 1;
  } catch (e) {
    if (isUniqueViolation(e)) throw nicknameTaken();
    throw e;
  }
  if (!inserted) {
    await assertActive(db, g.id, now);
    throw new GameError("full", `This gameday is full (${MAX_PLAYERS} players).`);
  }
  return { playerId: id, token, nickname };
}
