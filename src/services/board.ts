import type { Board } from "../contract";
import { Q } from "../db/queries";
import type { EventRow, PlayerRow } from "../db/rows";
import { rankPlayers } from "../domain/rank";

type BoardPlayer = Pick<PlayerRow, "id" | "nickname" | "mark_count" | "first_bingo_at" | "removed_at">;
type BoardEvent = Pick<EventRow, "id" | "player_id" | "type" | "word" | "at">;

/** Leaderboard plus feed events newer than `after` (at most 50, newest first). */
export async function boardState(db: D1Database, gid: string, after: number): Promise<Board> {
  const [playerRows, eventRows] = await db.batch([
    db.prepare(Q.playersOfGameday).bind(gid),
    db.prepare(Q.eventsAfter).bind(gid, after),
  ]);
  const players = playerRows!.results as BoardPlayer[];
  const events = eventRows!.results as BoardEvent[];
  const names = new Map(players.map((p) => [p.id, p.nickname]));
  return {
    leaderboard: rankPlayers(
      players
        .filter((p) => p.removed_at === null)
        .map((p) => ({ id: p.id, nickname: p.nickname, markCount: p.mark_count, bingoAt: p.first_bingo_at })),
    ),
    feed: events.map((e) => ({
      id: e.id,
      nickname: names.get(e.player_id) ?? "?",
      type: e.type,
      word: e.word,
      at: e.at,
    })),
  };
}
