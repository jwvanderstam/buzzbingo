export type EventType = "mark" | "unmark" | "bingo";

/** One line of the live feed. */
export interface FeedEntry {
  id: number;
  nickname: string;
  type: EventType;
  word: string | null;
  at: number;
}
