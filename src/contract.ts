/**
 * The data the Worker sends to the browser scripts, as page state or as JSON. Both sides import
 * these types, so a change on one side that the other doesn't follow fails the type check.
 */
import type { FeedEntry } from "./domain/feed";
import type { Standing } from "./domain/rank";

/** Embedded in the play page. */
export interface PlayState {
  gid: string;
  playerId: string;
  marks: number;
  endsAt: number;
  endedAt: number | null;
  bingoAt: number | null;
  bingoLine: number | null;
}

/** Embedded in the projector page. */
export interface HostScreenState {
  gid: string;
  joinUrl: string;
}

export interface Board {
  leaderboard: Standing[];
  feed: FeedEntry[];
}

interface GamedayStatus {
  endsAt: number;
  endedAt: number | null;
  active: boolean;
}

/** GET /g/:gid/api/state */
export interface StateResponse extends GamedayStatus, Board {
  version: number;
  me: {
    id: string;
    removed: boolean;
    marks: number;
    markCount: number;
    bingoAt: number | null;
    bingoLine: number | null;
  };
}

/** GET /g/:gid/api/host */
export interface HostStateResponse extends GamedayStatus, Board {
  version: string;
  code: string;
  locked: boolean;
}

/** POST /g/:gid/api/mark */
export interface MarkResponse {
  marks: number;
  markCount: number;
  bingoAt: number | null;
  bingoLine: number | null;
  newBingo: boolean;
}

/** POST /g/:gid/api/words */
export interface SuggestResponse {
  status: "pending" | "exists";
  message: string;
}

/** POST /g/:gid/resume */
export interface ResumeResponse {
  redirect: string;
}

/** Any refused JSON request. `code` is set when the game itself refused. */
export interface ErrorResponse {
  error: string;
  code?: string;
}
