import { Q } from "../db/queries";
import type { EventRow, GamedayRow, PlayerRow } from "../db/rows";
import { computeResults, type GamedayResults } from "../domain/results";
import { RESULTS_EVENT_CAP } from "../limits";

type ResultPlayerRow = Pick<
  PlayerRow,
  "id" | "nickname" | "card_json" | "marks" | "mark_count" | "first_bingo_at" | "removed_at"
>;
type ResultEventRow = Pick<EventRow, "player_id" | "type" | "word" | "at">;

/**
 * Final results of a gameday (meant for ended games, works on any). The leaderboard and word stats
 * come from the players table and are always complete; the timeline's first tap and the activity
 * chart come from the event log, which is capped.
 */
export async function gamedayResults(
  db: D1Database,
  g: GamedayRow,
  now: number,
  cap = RESULTS_EVENT_CAP,
): Promise<GamedayResults> {
  const [playerRows, eventRows] = await db.batch([
    db.prepare(Q.playersForResults).bind(g.id),
    db.prepare(Q.eventsForResults).bind(g.id, cap + 1),
  ]);
  const players = playerRows!.results as ResultPlayerRow[];
  const events = eventRows!.results as ResultEventRow[];
  const results = computeResults({
    startedAt: g.created_at,
    endedAt: Math.min(g.ended_at ?? g.ends_at, g.ends_at, now),
    players: players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      card: JSON.parse(p.card_json) as string[],
      marks: p.marks,
      markCount: p.mark_count,
      bingoAt: p.first_bingo_at,
      removed: p.removed_at !== null,
    })),
    events: events.slice(0, cap).map((e) => ({ playerId: e.player_id, type: e.type, word: e.word, at: e.at })),
  });
  return { ...results, partial: events.length > cap };
}
