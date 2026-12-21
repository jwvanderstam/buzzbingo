import { FREE_INDEX, isMarked } from "./bingo";
import { rankPlayers } from "./rank";

/** Everything the results page needs, computed from rows that are already stored. */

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
  type: "mark" | "unmark" | "bingo";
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

export interface Results {
  players: number;
  totalMarks: number;
  leaderboard: { id: string; nickname: string; markCount: number; bingoAt: number | null }[];
  words: WordStat[];
  timeline: TimelineEntry[];
  /** Marks per time bucket between the first and last mark event. Empty when nobody marked. */
  activity: { from: number; to: number; buckets: number[] };
}

export const ACTIVITY_BUCKETS = 24;

export function computeResults(input: {
  startedAt: number;
  endedAt: number;
  players: readonly ResultPlayer[];
  events: readonly ResultEvent[];
}): Results {
  const active = input.players.filter((p) => !p.removed);
  const activeIds = new Set(active.map((p) => p.id));
  const names = new Map(active.map((p) => [p.id, p.nickname]));
  const events = input.events.filter((e) => activeIds.has(e.playerId)).slice().sort((a, b) => a.at - b.at);

  const leaderboard = rankPlayers(
    active.map((p) => ({ id: p.id, nickname: p.nickname, markCount: p.markCount, bingoAt: p.bingoAt })),
  );

  // Word stats: from final card state (robust to un-taps), first-heard from the event log.
  const stats = new Map<string, WordStat>();
  for (const p of active) {
    p.card.forEach((word, i) => {
      if (i === FREE_INDEX) return;
      const s = stats.get(word) ?? { word, heardBy: 0, onCards: 0, firstAt: null };
      s.onCards++;
      if (isMarked(p.marks, i)) s.heardBy++;
      stats.set(word, s);
    });
  }
  for (const e of events) {
    if (e.type !== "mark" || e.word === null) continue;
    const s = stats.get(e.word);
    if (s && s.firstAt === null) s.firstAt = e.at;
  }
  const words = [...stats.values()]
    .filter((s) => s.heardBy > 0)
    .sort(
      (a, b) =>
        b.heardBy - a.heardBy ||
        b.heardBy / b.onCards - a.heardBy / a.onCards ||
        (a.firstAt ?? Infinity) - (b.firstAt ?? Infinity) ||
        a.word.localeCompare(b.word),
    );

  // Timeline: start, first tap, each player's first bingo in order, end.
  const timeline: TimelineEntry[] = [{ kind: "start", at: input.startedAt }];
  const firstMark = events.find((e) => e.type === "mark" && e.word !== null);
  if (firstMark) timeline.push({ kind: "first-mark", at: firstMark.at, nickname: names.get(firstMark.playerId)!, word: firstMark.word! });
  leaderboard
    .filter((p) => p.bingoAt !== null)
    .forEach((p, i) => timeline.push({ kind: "bingo", at: p.bingoAt!, nickname: p.nickname, place: i + 1 }));
  timeline.push({ kind: "end", at: input.endedAt });

  const marks = events.filter((e) => e.type === "mark");
  const activity = { from: 0, to: 0, buckets: [] as number[] };
  if (marks.length) {
    const from = marks[0]!.at;
    const to = Math.max(marks[marks.length - 1]!.at, from + 1);
    const buckets = new Array<number>(ACTIVITY_BUCKETS).fill(0);
    for (const e of marks) {
      const i = Math.min(ACTIVITY_BUCKETS - 1, Math.floor(((e.at - from) / (to - from)) * ACTIVITY_BUCKETS));
      buckets[i]!++;
    }
    Object.assign(activity, { from, to, buckets });
  }

  return {
    players: active.length,
    totalMarks: active.reduce((n, p) => n + p.markCount, 0),
    leaderboard,
    words,
    timeline,
    activity,
  };
}
