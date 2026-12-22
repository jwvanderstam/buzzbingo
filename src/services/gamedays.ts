import { Q } from "../db/queries";
import type { GamedayRow, GamedayStatusRow } from "../db/rows";
import { WORDS_PER_CARD } from "../domain/card";
import { GAMEDAY_MS, isActive } from "../domain/clock";
import { newId, newJoinCode, newToken, safeEqual, sha256Hex, TOKEN_RE } from "../lib/tokens";
import { GameError } from "./errors";
import { approvedWords } from "./words";

export const getGameday = (db: D1Database, gid: string) => db.prepare(Q.gamedayById).bind(gid).first<GamedayRow>();

export const getGamedayStatus = (db: D1Database, gid: string) =>
  db.prepare(Q.gamedayVersion).bind(gid).first<GamedayStatusRow>();

export async function assertActive(db: D1Database, gid: string, now: number): Promise<void> {
  const g = await getGamedayStatus(db, gid);
  if (!g || !isActive(g, now)) throw new GameError("ended", "This gameday has ended.");
}

export async function isHostToken(g: GamedayRow, token: string | undefined): Promise<boolean> {
  return !!token && TOKEN_RE.test(token) && safeEqual(await sha256Hex(token), g.host_token_hash);
}

/**
 * Start a gameday. With `customWords` (already validated) the gameday uses the host's own list;
 * otherwise it snapshots the shared pool of approved words.
 */
export async function createGameday(db: D1Database, now: number, customWords: readonly string[] | null = null) {
  const pool = customWords ?? (await approvedWords(db));
  if (pool.length < WORDS_PER_CARD) {
    throw new GameError(
      "too_few_words",
      customWords
        ? `A card needs ${WORDS_PER_CARD} different words (the list has ${pool.length}).`
        : `The word pool needs at least ${WORDS_PER_CARD} approved words to start a gameday (it has ${pool.length}).`,
    );
  }
  const id = newId();
  const code = newJoinCode();
  const hostToken = newToken();
  await db
    .prepare(Q.insertGameday)
    .bind(id, code, await sha256Hex(hostToken), now, now + GAMEDAY_MS, JSON.stringify(pool))
    .run();
  return { id, code, hostToken };
}

export async function endGameday(db: D1Database, gid: string, now: number): Promise<void> {
  await db.prepare(Q.endGameday).bind(gid, now).run();
}

export async function regenerateCode(db: D1Database, gid: string, now: number): Promise<void> {
  await db.prepare(Q.regenerateCode).bind(gid, newJoinCode(), now).run();
}
