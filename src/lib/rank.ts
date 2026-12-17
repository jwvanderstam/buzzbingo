export interface Standing {
  id: string;
  nickname: string;
  markCount: number;
  bingoAt: number | null;
}

/** Bingo time ascending (no bingo last), then more marks first, then nickname. */
export function rankPlayers<T extends Standing>(players: readonly T[]): T[] {
  return players.slice().sort((a, b) => {
    if (a.bingoAt !== b.bingoAt) {
      if (a.bingoAt === null) return 1;
      if (b.bingoAt === null) return -1;
      return a.bingoAt - b.bingoAt;
    }
    if (a.markCount !== b.markCount) return b.markCount - a.markCount;
    return a.nickname.localeCompare(b.nickname);
  });
}
