/** Table rows as D1 returns them (migrations/). Times are epoch milliseconds. */

import type { EventType } from "../domain/feed";
import type { WordStatus } from "../domain/words";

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
  status: WordStatus;
  submitted_by: string | null;
  created_at: number;
}

/** What a version check reads; enough to tell whether a gameday changed or ended. */
export type GamedayStatusRow = Pick<GamedayRow, "version" | "ends_at" | "ended_at">;

export interface EventRow {
  id: number;
  gameday_id: string;
  player_id: string;
  type: EventType;
  cell_index: number | null;
  word: string | null;
  at: number;
}
