-- Security hardening. Additive only, so the previous Worker keeps running during a deploy.

-- Accepted taps per player; capped so one player can't grow the event log without bound.
ALTER TABLE players ADD COLUMN taps INTEGER NOT NULL DEFAULT 0;

-- Counts join-code renewals. Join proofs are bound to it, so a renewal voids them even if the new
-- 4-digit code happens to equal an earlier one.
ALTER TABLE gamedays ADD COLUMN code_epoch INTEGER NOT NULL DEFAULT 0;

-- Server-side admin sessions, so signing out really revokes the cookie.
-- token_hash is HMAC(ADMIN_TOKEN, session token): rotating ADMIN_TOKEN invalidates every session.
CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX admin_sessions_expires_at ON admin_sessions(expires_at);
