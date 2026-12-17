-- Buzzword Bingo schema. All times are epoch milliseconds.

CREATE TABLE gamedays (
  id                   TEXT PRIMARY KEY,            -- 16 chars base64url (96 random bits)
  join_code            TEXT NOT NULL,               -- 4 digits
  host_token_hash      TEXT NOT NULL,               -- SHA-256 hex
  created_at           INTEGER NOT NULL,
  ends_at              INTEGER NOT NULL,            -- created_at + 24h
  ended_at             INTEGER,                     -- set when the host ends early
  pool_snapshot_json   TEXT NOT NULL,               -- approved words at creation
  version              INTEGER NOT NULL DEFAULT 0,  -- bumped on every change
  failed_code_attempts INTEGER NOT NULL DEFAULT 0   -- >= 100 locks code entry
);
CREATE INDEX gamedays_created_at ON gamedays(created_at);

CREATE TABLE players (
  id               TEXT PRIMARY KEY,
  gameday_id       TEXT NOT NULL REFERENCES gamedays(id) ON DELETE CASCADE,
  nickname         TEXT NOT NULL,
  nickname_norm    TEXT NOT NULL,
  token_hash       TEXT NOT NULL UNIQUE,
  card_json        TEXT NOT NULL,                   -- 25 strings, index 12 = FREE
  marks            INTEGER NOT NULL DEFAULT 4096,   -- 25-bit mask, FREE bit always set
  mark_count       INTEGER NOT NULL DEFAULT 0,
  first_bingo_at   INTEGER,
  first_bingo_line INTEGER,                         -- 0..11
  created_at       INTEGER NOT NULL,
  removed_at       INTEGER,
  UNIQUE (gameday_id, nickname_norm)
);

-- Feed, and the timestamp of every mark/unmark.
CREATE TABLE events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  gameday_id TEXT NOT NULL REFERENCES gamedays(id) ON DELETE CASCADE,
  player_id  TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('mark', 'unmark', 'bingo')),
  cell_index INTEGER,
  word       TEXT,
  at         INTEGER NOT NULL
);
CREATE INDEX events_gameday_id ON events(gameday_id, id);

CREATE TABLE words (
  id           INTEGER PRIMARY KEY,
  text         TEXT NOT NULL,
  text_norm    TEXT NOT NULL UNIQUE,
  status       TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_by TEXT,
  created_at   INTEGER NOT NULL,
  decided_at   INTEGER
);
CREATE INDEX words_status ON words(status, created_at);

-- Sliding-window rate limiter. Keys hold hashed IPs or player ids, never raw IPs.
CREATE TABLE rate_events (
  key TEXT NOT NULL,
  at  INTEGER NOT NULL
);
CREATE INDEX rate_events_key_at ON rate_events(key, at);
CREATE INDEX rate_events_at ON rate_events(at);
