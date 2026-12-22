import { isUniqueViolation } from "../db/errors";
import { Q } from "../db/queries";
import type { WordRow } from "../db/rows";
import { normKey } from "../domain/normalize";
import type { WordStatus } from "../domain/words";

export async function approvedWords(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(Q.approvedWords).all<{ text: string }>();
  return results.map((r) => r.text);
}

/** Queue a player's suggestion for review. "full": too many suggestions are waiting already. */
export async function suggestWord(
  db: D1Database,
  text: string,
  nickname: string,
  now: number,
): Promise<"pending" | "exists" | "full"> {
  const key = normKey(text);
  const res = await db.prepare(Q.insertPendingWord).bind(text, key, nickname, now).run();
  if (res.meta.changes === 1) return "pending";
  return (await db.prepare(Q.wordExists).bind(key).first()) ? "exists" : "full";
}

// ---- Admin ----

export type WordAction = "approve" | "reject" | "delete";

/** The words with this status, and how many words each status has. */
export async function listWords(db: D1Database, status: WordStatus) {
  const [words, counts] = await db.batch([db.prepare(Q.wordsByStatus).bind(status), db.prepare(Q.wordCounts)]);
  return {
    words: words!.results as WordRow[],
    counts: Object.fromEntries((counts!.results as { status: string; n: number }[]).map((r) => [r.status, r.n])),
  };
}

export async function applyToWords(
  db: D1Database,
  ids: readonly number[],
  action: WordAction,
  now: number,
): Promise<void> {
  await db.batch(
    ids.map((id) =>
      action === "delete"
        ? db.prepare(Q.deleteWord).bind(id)
        : db.prepare(Q.setWordStatus).bind(id, action === "approve" ? "approved" : "rejected", now),
    ),
  );
}

/** False when another word already has this text. */
export async function editWord(db: D1Database, id: number, text: string): Promise<boolean> {
  try {
    await db.prepare(Q.editWord).bind(id, text, normKey(text)).run();
    return true;
  } catch (e) {
    if (isUniqueViolation(e)) return false;
    throw e;
  }
}
