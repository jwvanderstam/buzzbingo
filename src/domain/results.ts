import { FREE_INDEX, isMarked } from "./bingo";
import type { EventType } from "./feed";
import { rankPlayers, type Standing } from "./rank";

export interface ResultPlayer {
  id: string;
  nickname: string;
  card: string[];
  marks: number;
  markCount: number;
  bingoAt: number | null;
  removed: boolean;
}

export interface ResultEvent {
  playerId: string;
  type: EventType;
  word: string | null;
  at: number;
}

export interface WordStat {
  word: string;
  /** Players (not removed) who had this word marked when the game ended. */
  heardBy: number;
  /** Players (not removed) who had this word on their card. */
  onCards: number;
  /** First time anyone (not removed) marked it. */
  firstAt: number | null;
}

export type TimelineEntry =
  | { kind: "start"; at: number }
  | { kind: "first-mark"; at: number; nickname: string; word: string }
  | { kind: "bingo"; at: number; nickname: string; place: number }
  | { kind: "end"; at: number };

/** Marks per time bucket between the first and last mark event. Empty when nobody marked. */
export interface Activity {
  from: number;
  to: number;
  buckets: number[];
}

export interface Results {
  players: number;
  totalMarks: number;
  leaderboard: Standing[];
  words: WordStat[];
  timeline: TimelineEntry[];
  activity: Activity;
}

/** `partial`: the event log was too long to read whole, so the timeline and activity stop early. */
export type GamedayResults = Results & { partial: boolean };

export const ACTIVITY_BUCKETS = 24;

/** Everything the results page needs. Removed players and their taps don't count. */
export function computeResults(input: {
  startedAt: number;
  endedAt: number;
  players: readonly ResultPlayer[];
  events: readonly ResultEvent[];
}): Results {
  const players = input.players.filter((p) => !p.removed);
  const ids = new Set(players.map((p) => p.id));
  const marks = input.events.filter((e) => e.type === "mark" && ids.has(e.playerId)).sort((a, b) => a.at - b.at);
  const leaderboard = rankPlayers(
    players.map((p) => ({ id: p.id, nickname: p.nickname, markCount: p.markCount, bingoAt: p.bingoAt })),
  );
  return {
    players: players.length,
    totalMarks: players.reduce((n, p) => n + p.markCount, 0),
    leaderboard,
    words: wordStats(players, marks),
    timeline: [
      { kind: "start", at: input.startedAt },
      ...firstMark(players, marks),
      ...bingos(leaderboard),
      { kind: "end", at: input.endedAt },
    ],
    activity: activityOf(marks),
  };
}

/** Marked words, most-heard first. Counts come from the final cards (robust to un-taps), `firstAt` from the log. */
function wordStats(players: readonly ResultPlayer[], marks: readonly ResultEvent[]): WordStat[] {
  const stats = new Map<string, WordStat>();
  for (const p of players) {
    p.card.forEach((word, i) => {
      if (i === FREE_INDEX) return;
      const s = stats.get(word) ?? { word, heardBy: 0, onCards: 0, firstAt: null };
      s.onCards++;
      if (isMarked(p.marks, i)) s.heardBy++;
      stats.set(word, s);
    });
  }
  for (const e of marks) {
    const s = e.word === null ? undefined : stats.get(e.word);
    if (s && s.firstAt === null) s.firstAt = e.at;
  }
  return [...stats.values()].filter((s) => s.heardBy > 0).sort(byMostHeard);
}

const byMostHeard = (a: WordStat, b: WordStat) =>
  b.heardBy - a.heardBy ||
  b.heardBy / b.onCards - a.heardBy / a.onCards ||
  (a.firstAt ?? Infinity) - (b.firstAt ?? Infinity) ||
  a.word.localeCompare(b.word);

function firstMark(players: readonly ResultPlayer[], marks: readonly ResultEvent[]): TimelineEntry[] {
  const first = marks.find((e) => e.word !== null);
  const by = first && players.find((p) => p.id === first.playerId);
  return by ? [{ kind: "first-mark", at: first.at, nickname: by.nickname, word: first.word! }] : [];
}

/** Each player's first bingo, in order. */
const bingos = (leaderboard: readonly Standing[]): TimelineEntry[] =>
  leaderboard
    .filter((p) => p.bingoAt !== null)
    .map((p, i) => ({ kind: "bingo", at: p.bingoAt!, nickname: p.nickname, place: i + 1 }));

function activityOf(marks: readonly ResultEvent[]): Activity {
  if (marks.length === 0) return { from: 0, to: 0, buckets: [] };
  const from = marks[0]!.at;
  const to = Math.max(marks[marks.length - 1]!.at, from + 1);
  const buckets = new Array<number>(ACTIVITY_BUCKETS).fill(0);
  for (const e of marks) {
    const i = Math.min(ACTIVITY_BUCKETS - 1, Math.floor(((e.at - from) / (to - from)) * ACTIVITY_BUCKETS));
    buckets[i]!++;
  }
  return { from, to, buckets };
}
