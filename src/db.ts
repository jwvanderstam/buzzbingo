/**
 * All SQL lives here. Every query is index-backed; test/indexes.test.ts runs
 * EXPLAIN QUERY PLAN over this map and fails on a full table scan.
 */
const ACTIVE_GAMEDAY = (idParam: string, nowParam: string) =>
  `EXISTS (SELECT 1 FROM gamedays WHERE id = ${idParam} AND ended_at IS NULL AND ends_at > ${nowParam})`;

export const Q = {
  // gamedays
  gamedayById: "SELECT * FROM gamedays WHERE id = ?1",
  gamedayVersion: "SELECT version, ends_at, ended_at FROM gamedays WHERE id = ?1",
  insertGameday:
    "INSERT INTO gamedays (id, join_code, host_token_hash, created_at, ends_at, pool_snapshot_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
  bumpVersion: "UPDATE gamedays SET version = version + 1 WHERE id = ?1 AND ended_at IS NULL AND ends_at > ?2",
  endGameday:
    "UPDATE gamedays SET ended_at = ?2, version = version + 1 WHERE id = ?1 AND ended_at IS NULL AND ends_at > ?2",
  regenerateCode:
    "UPDATE gamedays SET join_code = ?2, failed_code_attempts = 0, version = version + 1 WHERE id = ?1 AND ended_at IS NULL AND ends_at > ?3",
  failedCode: "UPDATE gamedays SET failed_code_attempts = failed_code_attempts + 1 WHERE id = ?1",
  purgeGamedays: "DELETE FROM gamedays WHERE created_at < ?1",

  // players
  playerByToken: "SELECT * FROM players WHERE token_hash = ?1",
  playerById: "SELECT * FROM players WHERE id = ?1",
  nicknameTaken: "SELECT 1 FROM players WHERE gameday_id = ?1 AND nickname_norm = ?2",
  insertPlayer: `INSERT INTO players (id, gameday_id, nickname, nickname_norm, token_hash, card_json, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE ${ACTIVE_GAMEDAY("?2", "?7")}`,
  updateMarks: `UPDATE players SET marks = ?3, mark_count = ?4,
      first_bingo_at = COALESCE(first_bingo_at, ?5), first_bingo_line = COALESCE(first_bingo_line, ?6)
    WHERE id = ?1 AND marks = ?2 AND gameday_id = ?7 AND removed_at IS NULL AND ${ACTIVE_GAMEDAY("?7", "?8")}`,
  playersOfGameday:
    "SELECT id, nickname, mark_count, first_bingo_at, removed_at FROM players WHERE gameday_id = ?1",
  playersForResults:
    "SELECT id, nickname, card_json, marks, mark_count, first_bingo_at, removed_at FROM players WHERE gameday_id = ?1",
  removePlayer: `UPDATE players SET removed_at = ?3
    WHERE id = ?1 AND gameday_id = ?2 AND removed_at IS NULL AND ${ACTIVE_GAMEDAY("?2", "?3")}`,

  // events (feed)
  insertEvent: "INSERT INTO events (gameday_id, player_id, type, cell_index, word, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
  eventsAfter:
    "SELECT id, player_id, type, word, at FROM events WHERE gameday_id = ?1 AND id > ?2 ORDER BY id DESC LIMIT 50",
  // Whole log for the results page; capped (one row over the cap, to detect truncation) so a huge
  // game can't blow the read budget. Callers pass the cap + 1 as ?2.
  eventsForResults: "SELECT player_id, type, word, at FROM events WHERE gameday_id = ?1 ORDER BY id LIMIT ?2",

  // words
  approvedWords: "SELECT text FROM words WHERE status = 'approved'",
  insertPendingWord:
    "INSERT OR IGNORE INTO words (text, text_norm, status, submitted_by, created_at) VALUES (?1, ?2, 'pending', ?3, ?4)",
  wordsByStatus:
    "SELECT id, text, status, submitted_by, created_at FROM words WHERE status = ?1 ORDER BY created_at DESC LIMIT 500",
  wordCounts: "SELECT status, COUNT(*) AS n FROM words GROUP BY status",
  setWordStatus: "UPDATE words SET status = ?2, decided_at = ?3 WHERE id = ?1",
  editWord: "UPDATE words SET text = ?2, text_norm = ?3 WHERE id = ?1",
  deleteWord: "DELETE FROM words WHERE id = ?1",

  // rate limiting
  rateCount: "SELECT COUNT(*) AS n FROM (SELECT 1 FROM rate_events WHERE key = ?1 AND at > ?2 LIMIT ?3)",
  rateInsert: "INSERT INTO rate_events (key, at) VALUES (?1, ?2)",
  purgeRate: "DELETE FROM rate_events WHERE at < ?1",
} as const;

export interface GamedayRow {
  id: string;
  join_code: string;
  host_token_hash: string;
  created_at: number;
  ends_at: number;
  ended_at: number | null;
  pool_snapshot_json: string;
  version: number;
  failed_code_attempts: number;
}

export interface PlayerRow {
  id: string;
  gameday_id: string;
  nickname: string;
  nickname_norm: string;
  token_hash: string;
  card_json: string;
  marks: number;
  mark_count: number;
  first_bingo_at: number | null;
  first_bingo_line: number | null;
  created_at: number;
  removed_at: number | null;
}

export interface WordRow {
  id: number;
  text: string;
  status: "pending" | "approved" | "rejected";
  submitted_by: string | null;
  created_at: number;
}

export const getGameday = (db: D1Database, id: string) => db.prepare(Q.gamedayById).bind(id).first<GamedayRow>();
