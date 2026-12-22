/** Most players in one gameday at a time (removed players don't count). */
export const MAX_PLAYERS = 200;
/** Most accepted taps per player per gameday; each one costs four row writes. */
export const MAX_TAPS = 1000;
/** Most suggestions waiting for review, across all gamedays. */
export const MAX_PENDING_WORDS = 500;
/** Wrong codes, from anyone, after which a gameday stops accepting codes until the host makes a new one. */
export const CODE_LOCK_TOTAL = 100;

/** Events for a key inside the window; counting stops at the limit. */
const RECENT = (key: string, since: string, limit: string) =>
  `(SELECT COUNT(*) FROM (SELECT 1 FROM rate_events WHERE key = ${key} AND at > ${since} LIMIT ${limit}))`;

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
  // Same transaction as insertPlayer: a refused join must not make every player refetch the game.
  bumpVersionIfJoined: `UPDATE gamedays SET version = version + 1
    WHERE id = ?1 AND EXISTS (SELECT 1 FROM players WHERE id = ?2)`,
  endGameday:
    "UPDATE gamedays SET ended_at = ?2, version = version + 1 WHERE id = ?1 AND ended_at IS NULL AND ends_at > ?2",
  regenerateCode:
    "UPDATE gamedays SET join_code = ?2, code_epoch = code_epoch + 1, failed_code_attempts = 0, version = version + 1 WHERE id = ?1 AND ended_at IS NULL AND ends_at > ?3",
  // Checking a join code. These three run in one D1 batch (one transaction, and D1 runs transactions
  // one at a time), so judging a guess and counting it can't be separated by parallel requests.
  // ?1 gameday, ?2 code, ?3 rate key, ?4 window start, ?5 per-IP limit, ?6 now (last statement only)
  codeVerdict: `SELECT join_code = ?2 AS ok, failed_code_attempts AS failed, ${RECENT("?3", "?4", "?5")} AS recent
    FROM gamedays WHERE id = ?1`,
  countWrongCode: `UPDATE gamedays SET failed_code_attempts = failed_code_attempts + 1
    WHERE id = ?1 AND join_code <> ?2 AND failed_code_attempts < ${CODE_LOCK_TOTAL} AND ${RECENT("?3", "?4", "?5")} < ?5`,
  recordWrongCode: `INSERT INTO rate_events (key, at)
    SELECT ?3, ?6 FROM gamedays WHERE id = ?1 AND join_code <> ?2 AND ${RECENT("?3", "?4", "?5")} < ?5`,
  purgeGamedays: "DELETE FROM gamedays WHERE created_at < ?1",

  // players
  playerByToken: "SELECT * FROM players WHERE token_hash = ?1",
  playerById: "SELECT * FROM players WHERE id = ?1",
  nicknameTaken: "SELECT 1 FROM players WHERE gameday_id = ?1 AND nickname_norm = ?2",
  insertPlayer: `INSERT INTO players (id, gameday_id, nickname, nickname_norm, token_hash, card_json, created_at)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE ${ACTIVE_GAMEDAY("?2", "?7")}
      AND (SELECT COUNT(*) FROM players WHERE gameday_id = ?2 AND removed_at IS NULL) < ${MAX_PLAYERS}`,
  updateMarks: `UPDATE players SET marks = ?3, mark_count = ?4, taps = taps + 1,
      first_bingo_at = COALESCE(first_bingo_at, ?5), first_bingo_line = COALESCE(first_bingo_line, ?6)
    WHERE id = ?1 AND marks = ?2 AND gameday_id = ?7 AND removed_at IS NULL AND taps < ${MAX_TAPS} AND ${ACTIVE_GAMEDAY("?7", "?8")}`,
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
  insertPendingWord: `INSERT OR IGNORE INTO words (text, text_norm, status, submitted_by, created_at)
    SELECT ?1, ?2, 'pending', ?3, ?4 WHERE (SELECT COUNT(*) FROM words WHERE status = 'pending') < ${MAX_PENDING_WORDS}`,
  wordExists: "SELECT 1 FROM words WHERE text_norm = ?1",
  // Nicknames must not outlive the gameday they were used in.
  forgetSubmitters: `UPDATE words SET submitted_by = NULL
    WHERE status IN ('pending', 'approved', 'rejected') AND created_at < ?1 AND submitted_by IS NOT NULL`,
  wordsByStatus:
    "SELECT id, text, status, submitted_by, created_at FROM words WHERE status = ?1 ORDER BY created_at DESC LIMIT 500",
  wordCounts: "SELECT status, COUNT(*) AS n FROM words GROUP BY status",
  setWordStatus: "UPDATE words SET status = ?2, decided_at = ?3 WHERE id = ?1",
  editWord: "UPDATE words SET text = ?2, text_norm = ?3 WHERE id = ?1",
  deleteWord: "DELETE FROM words WHERE id = ?1",

  // rate limiting
  // Check and record in one statement: 1 row changed = allowed.
  rateTake: `INSERT INTO rate_events (key, at) SELECT ?1, ?2 WHERE ${RECENT("?1", "?3", "?4")} < ?4`,
  purgeRate: "DELETE FROM rate_events WHERE at < ?1",

  // admin sessions
  insertAdminSession: "INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?1, ?2)",
  adminSession: "SELECT 1 FROM admin_sessions WHERE token_hash = ?1 AND expires_at > ?2",
  deleteAdminSession: "DELETE FROM admin_sessions WHERE token_hash = ?1",
  purgeAdminSessions: "DELETE FROM admin_sessions WHERE expires_at < ?1",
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
  code_epoch: number;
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
  taps: number;
}

export interface WordRow {
  id: number;
  text: string;
  status: "pending" | "approved" | "rejected";
  submitted_by: string | null;
  created_at: number;
}

export const getGameday = (db: D1Database, id: string) => db.prepare(Q.gamedayById).bind(id).first<GamedayRow>();
