import { CODE_LOCK_TOTAL, type GamedayRow, MAX_PLAYERS, MAX_TAPS, type PlayerRow, Q } from "./db";
import { countMarks, firstCompletedLine, setCell } from "./lib/bingo";
import { cardFor, WORDS_PER_CARD } from "./lib/card";
import { GAMEDAY_MS, isActive } from "./lib/clock";
import { collapse, normKey } from "./lib/normalize";
import { rankPlayers } from "./lib/rank";
import { computeResults, type ResultEvent } from "./lib/results";
import { newId, newJoinCode, newToken, sha256Hex } from "./lib/tokens";

export type GameErrorCode = "too_few_words" | "ended" | "removed" | "nickname_taken" | "conflict" | "full" | "tap_limit";

export class GameError extends Error {
  constructor(public readonly code: GameErrorCode, message: string) {
    super(message);
  }
}

/**
 * Start a gameday. With `customWords` (already validated) the gameday uses the host's own list;
 * otherwise it snapshots the shared pool of approved words.
 */
export async function createGameday(db: D1Database, now: number, customWords: readonly string[] | null = null) {
  let pool: string[];
  if (customWords) {
    pool = [...customWords];
  } else {
    const { results } = await db.prepare(Q.approvedWords).all<{ text: string }>();
    pool = results.map((r) => r.text);
  }
  if (customWords && pool.length < WORDS_PER_CARD) {
    throw new GameError("too_few_words", `A card needs ${WORDS_PER_CARD} different words (the list has ${pool.length}).`);
  }
  if (pool.length < WORDS_PER_CARD) {
    throw new GameError(
      "too_few_words",
      `The word pool needs at least ${WORDS_PER_CARD} approved words to start a gameday (it has ${pool.length}).`,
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

export async function joinGameday(db: D1Database, g: GamedayRow, nicknameInput: string, now: number) {
  const nickname = collapse(nicknameInput);
  const norm = normKey(nickname);
  if (await db.prepare(Q.nicknameTaken).bind(g.id, norm).first()) {
    throw new GameError("nickname_taken", "That nickname is taken in this gameday. Pick another one.");
  }
  const id = newId();
  const token = newToken();
  const card = await cardFor(JSON.parse(g.pool_snapshot_json) as string[], g.id, id);
  let changes: number;
  try {
    const [ins] = await db.batch([
      db.prepare(Q.insertPlayer).bind(id, g.id, nickname, norm, await sha256Hex(token), JSON.stringify(card), now),
      db.prepare(Q.bumpVersionIfJoined).bind(g.id, id),
    ]);
    changes = ins!.meta.changes;
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new GameError("nickname_taken", "That nickname is taken in this gameday. Pick another one.");
    throw e;
  }
  if (changes !== 1) {
    await assertActive(db, g.id, now);
    throw new GameError("full", `This gameday is full (${MAX_PLAYERS} players).`);
  }
  return { playerId: id, token, nickname };
}

export type CodeResult = "ok" | "wrong" | "limited" | "locked";

/**
 * Judge a join code and count it if it is wrong, in one transaction. A guess that is over the
 * per-network limit or arrives after the lock is refused without saying whether it was right.
 */
export async function checkJoinCode(
  db: D1Database, gid: string, code: string, key: string, limit: number, windowMs: number, now: number,
): Promise<CodeResult> {
  const args = [gid, code, key, now - windowMs, limit];
  const [verdict] = await db.batch<{ ok: number; failed: number; recent: number }>([
    db.prepare(Q.codeVerdict).bind(...args),
    db.prepare(Q.countWrongCode).bind(...args),
    db.prepare(Q.recordWrongCode).bind(...args, now),
  ]);
  const v = verdict!.results[0];
  if (!v || v.failed >= CODE_LOCK_TOTAL) return "locked";
  if (v.recent >= limit) return "limited";
  return v.ok ? "ok" : "wrong";
}

/**
 * Set one cell to the wanted state for this player. Idempotent. The UPDATE is guarded by
 * ownership, removal and gameday activity, and by the previous marks value (optimistic lock).
 */
export async function setMark(db: D1Database, player: PlayerRow, cell: number, marked: boolean, now: number) {
  let p = player;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (p.removed_at !== null) throw new GameError("removed", "You were removed from this gameday.");
    if (p.taps >= MAX_TAPS) throw new GameError("tap_limit", "That's a lot of tapping. You've reached the limit for this gameday.");
    const next = setCell(p.marks, cell, marked);
    if (next === p.marks) {
      await assertActive(db, p.gameday_id, now);
      return { player: p, newBingo: false };
    }
    const line = p.first_bingo_at === null ? firstCompletedLine(next) : null;
    const bingoAt = line === null ? null : now;
    const count = countMarks(next);
    const res = await db
      .prepare(Q.updateMarks)
      .bind(p.id, p.marks, next, count, bingoAt, line, p.gameday_id, now)
      .run();
    if (res.meta.changes === 1) {
      const word = (JSON.parse(p.card_json) as string[])[cell] ?? null;
      const stmts = [db.prepare(Q.insertEvent).bind(p.gameday_id, p.id, marked ? "mark" : "unmark", cell, word, now)];
      if (line !== null) stmts.push(db.prepare(Q.insertEvent).bind(p.gameday_id, p.id, "bingo", null, null, now));
      stmts.push(db.prepare(Q.bumpVersion).bind(p.gameday_id, now));
      await db.batch(stmts);
      const updated: PlayerRow = {
        ...p,
        marks: next,
        mark_count: count,
        taps: p.taps + 1,
        first_bingo_at: p.first_bingo_at ?? bingoAt,
        first_bingo_line: p.first_bingo_line ?? line,
      };
      return { player: updated, newBingo: line !== null };
    }
    // Nothing changed: game over, removed, or a concurrent tap changed marks. Find out which.
    await assertActive(db, p.gameday_id, now);
    const fresh = await db.prepare(Q.playerById).bind(p.id).first<PlayerRow>();
    if (!fresh) throw new GameError("removed", "Player not found.");
    p = fresh;
  }
  throw new GameError("conflict", "Please try again.");
}

async function assertActive(db: D1Database, gid: string, now: number) {
  const g = await db.prepare(Q.gamedayVersion).bind(gid).first<{ ends_at: number; ended_at: number | null }>();
  if (!g || !isActive(g, now)) throw new GameError("ended", "This gameday has ended.");
}

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  markCount: number;
  bingoAt: number | null;
}
export interface FeedEntry {
  id: number;
  nickname: string;
  type: "mark" | "unmark" | "bingo";
  word: string | null;
  at: number;
}

/** Leaderboard plus feed events newer than `after` (at most 50, newest first). */
export async function boardState(db: D1Database, gid: string, after: number) {
  const [players, events] = await db.batch([
    db.prepare(Q.playersOfGameday).bind(gid),
    db.prepare(Q.eventsAfter).bind(gid, after),
  ]);
  type P = { id: string; nickname: string; mark_count: number; first_bingo_at: number | null; removed_at: number | null };
  type E = { id: number; player_id: string; type: FeedEntry["type"]; word: string | null; at: number };
  const all = players!.results as P[];
  const names = new Map(all.map((p) => [p.id, p.nickname]));
  const leaderboard: LeaderboardEntry[] = rankPlayers(
    all
      .filter((p) => p.removed_at === null)
      .map((p) => ({ id: p.id, nickname: p.nickname, markCount: p.mark_count, bingoAt: p.first_bingo_at })),
  );
  const feed: FeedEntry[] = (events!.results as E[]).map((e) => ({
    id: e.id,
    nickname: names.get(e.player_id) ?? "?",
    type: e.type,
    word: e.word,
    at: e.at,
  }));
  return { leaderboard, feed };
}

export const RESULTS_EVENT_CAP = 20_000;

/**
 * Final results of a gameday (meant for ended games, works on any). The leaderboard and word stats
 * come from the players table and are always complete; the timeline's first tap and the activity
 * chart come from the event log, which is capped, and `partial` says when it was cut off.
 */
export async function gamedayResults(db: D1Database, g: GamedayRow, now: number, cap = RESULTS_EVENT_CAP) {
  const [players, eventRows] = await db.batch([
    db.prepare(Q.playersForResults).bind(g.id),
    db.prepare(Q.eventsForResults).bind(g.id, cap + 1),
  ]);
  const partial = eventRows!.results.length > cap;
  const events = { results: eventRows!.results.slice(0, cap) };
  type P = Pick<PlayerRow, "id" | "nickname" | "card_json" | "marks" | "mark_count" | "first_bingo_at" | "removed_at">;
  type E = { player_id: string; type: ResultEvent["type"]; word: string | null; at: number };
  const results = computeResults({
    startedAt: g.created_at,
    endedAt: Math.min(g.ended_at ?? g.ends_at, g.ends_at, now),
    players: (players!.results as P[]).map((p) => ({
      id: p.id,
      nickname: p.nickname,
      card: JSON.parse(p.card_json) as string[],
      marks: p.marks,
      markCount: p.mark_count,
      bingoAt: p.first_bingo_at,
      removed: p.removed_at !== null,
    })),
    events: (events.results as E[]).map((e) => ({ playerId: e.player_id, type: e.type, word: e.word, at: e.at })),
  });
  return { ...results, partial };
}

export async function endGameday(db: D1Database, gid: string, now: number) {
  await db.prepare(Q.endGameday).bind(gid, now).run();
}

export async function regenerateCode(db: D1Database, gid: string, now: number) {
  await db.prepare(Q.regenerateCode).bind(gid, newJoinCode(), now).run();
}

export async function removePlayer(db: D1Database, gid: string, playerId: string, now: number) {
  const res = await db.prepare(Q.removePlayer).bind(playerId, gid, now).run();
  if (res.meta.changes === 1) await db.prepare(Q.bumpVersion).bind(gid, now).run();
}

/** Daily housekeeping. Correctness never depends on this running. */
export async function purge(db: D1Database, now: number) {
  await db.batch([
    db.prepare(Q.purgeGamedays).bind(now - 30 * 24 * 60 * 60 * 1000),
    db.prepare(Q.forgetSubmitters).bind(now - 30 * 24 * 60 * 60 * 1000),
    db.prepare(Q.purgeRate).bind(now - 24 * 60 * 60 * 1000),
    db.prepare(Q.purgeAdminSessions).bind(now),
  ]);
}
