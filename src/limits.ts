/** Every cap and rate limit in one place. SECURITY.md explains why each one exists. */

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Most players in one gameday at a time (removed players don't count). */
export const MAX_PLAYERS = 200;
/** Most accepted taps per player per gameday; each one costs four row writes. */
export const MAX_TAPS = 1000;
/** Most suggestions waiting for review, across all gamedays. */
export const MAX_PENDING_WORDS = 500;
/** Wrong codes, from anyone, after which a gameday stops accepting codes until the host makes a new one. */
export const CODE_LOCK_TOTAL = 100;

/** Longest nickname and word, in characters. */
export const NICK_MAX = 20;
export const WORD_MAX = 40;
/** A host's own word list: most words, and most characters of raw input. */
export const CUSTOM_WORDS_MAX = 200;
export const CUSTOM_WORDS_INPUT_MAX = 20_000;
/** Largest request we accept, in bytes. The biggest legitimate one is a host's own word list. */
export const BODY_MAX = 200 * 1024;
/** Most log entries read for one results page, so a huge game can't blow the read budget. */
export const RESULTS_EVENT_CAP = 20_000;
/** An admin token shorter than this gets a warning on the admin page. */
export const MIN_ADMIN_TOKEN = 24;

export interface RateLimitRule {
  limit: number;
  windowMs: number;
}

/** Exact sliding-window limits, enforced in D1 by services/ratelimit.ts. */
export const RATE_LIMITS = {
  create: { limit: 10, windowMs: HOUR },
  wrongCode: { limit: 5, windowMs: 10 * MINUTE },
  word: { limit: 5, windowMs: 10 * MINUTE },
  adminLogin: { limit: 10, windowMs: 10 * MINUTE },
} as const satisfies Record<string, RateLimitRule>;

/** How long stored data is kept; see services/housekeeping.ts. */
export const RETENTION = { gamedaysMs: 30 * DAY, rateEventsMs: DAY } as const;
