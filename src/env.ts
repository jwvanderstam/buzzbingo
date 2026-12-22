export interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
  SESSION_SECRET: string;
  /** Coarse per-location flood brakes (wrangler.jsonc "ratelimits"); the exact limits live in D1. */
  RL_NETWORK?: RateLimit;
  RL_PLAYER?: RateLimit;
}
