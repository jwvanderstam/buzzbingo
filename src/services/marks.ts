import { Q } from "../db/queries";
import type { PlayerRow } from "../db/rows";
import { countMarks, firstCompletedLine, setCell } from "../domain/bingo";
import { MAX_TAPS } from "../limits";
import { GameError } from "./errors";
import { assertActive } from "./gamedays";

const MAX_ATTEMPTS = 3;

/**
 * Set one cell to the wanted state for this player. Idempotent. The UPDATE is guarded by
 * ownership, removal and gameday activity, and by the previous marks value (optimistic lock).
 */
export async function setMark(db: D1Database, player: PlayerRow, cell: number, marked: boolean, now: number) {
  let p = player;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (p.removed_at !== null) throw new GameError("removed", "You were removed from this gameday.");
    if (p.taps >= MAX_TAPS)
      throw new GameError("tap_limit", "That's a lot of tapping. You've reached the limit for this gameday.");
    const marks = setCell(p.marks, cell, marked);
    if (marks === p.marks) {
      await assertActive(db, p.gameday_id, now);
      return { player: p, newBingo: false };
    }
    const updated = withMarks(p, marks, now);
    if (await saveMarks(db, p, updated, now)) {
      const newBingo = p.first_bingo_at === null && updated.first_bingo_at !== null;
      await logTap(db, p, cell, marked, newBingo, now);
      return { player: updated, newBingo };
    }
    // Nothing changed: game over, removed, or a concurrent tap changed marks. Find out which.
    await assertActive(db, p.gameday_id, now);
    const fresh = await db.prepare(Q.playerById).bind(p.id).first<PlayerRow>();
    if (!fresh) throw new GameError("removed", "Player not found.");
    p = fresh;
  }
  throw new GameError("conflict", "Please try again.");
}

/** The player after an accepted tap. The first bingo is kept, also when a cell is un-tapped later. */
function withMarks(p: PlayerRow, marks: number, now: number): PlayerRow {
  const line = p.first_bingo_at === null ? firstCompletedLine(marks) : null;
  return {
    ...p,
    marks,
    mark_count: countMarks(marks),
    taps: p.taps + 1,
    first_bingo_at: p.first_bingo_at ?? (line === null ? null : now),
    first_bingo_line: p.first_bingo_line ?? line,
  };
}

/** False when a guard in the statement refused the write. */
async function saveMarks(db: D1Database, before: PlayerRow, after: PlayerRow, now: number): Promise<boolean> {
  const res = await db
    .prepare(Q.updateMarks)
    .bind(
      before.id,
      before.marks,
      after.marks,
      after.mark_count,
      after.first_bingo_at,
      after.first_bingo_line,
      before.gameday_id,
      now,
    )
    .run();
  return res.meta.changes === 1;
}

async function logTap(
  db: D1Database,
  p: PlayerRow,
  cell: number,
  marked: boolean,
  newBingo: boolean,
  now: number,
): Promise<void> {
  const word = (JSON.parse(p.card_json) as string[])[cell] ?? null;
  const event = db.prepare(Q.insertEvent);
  await db.batch([
    event.bind(p.gameday_id, p.id, marked ? "mark" : "unmark", cell, word, now),
    ...(newBingo ? [event.bind(p.gameday_id, p.id, "bingo", null, null, now)] : []),
    db.prepare(Q.bumpVersion).bind(p.gameday_id, now),
  ]);
}
