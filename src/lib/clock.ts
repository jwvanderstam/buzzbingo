export const GAMEDAY_MS = 24 * 60 * 60 * 1000;

export interface GamedayTimes {
  ends_at: number;
  ended_at: number | null;
}

/** The single definition of "active": not ended early and before ends_at. */
export function isActive(g: GamedayTimes, now: number): boolean {
  return g.ended_at === null && now < g.ends_at;
}
