export const SIZE = 5;
export const CELLS = SIZE * SIZE;
export const FREE_INDEX = 12;
export const FREE_BIT = 1 << FREE_INDEX;

const bit = (i: number) => 1 << i;

/** The 12 winning lines as cell-index arrays: 5 rows, 5 columns, 2 diagonals. */
export const LINES: readonly (readonly number[])[] = (() => {
  const lines: number[][] = [];
  for (let r = 0; r < SIZE; r++) lines.push([0, 1, 2, 3, 4].map((c) => r * SIZE + c));
  for (let c = 0; c < SIZE; c++) lines.push([0, 1, 2, 3, 4].map((r) => r * SIZE + c));
  lines.push([0, 6, 12, 18, 24]);
  lines.push([4, 8, 12, 16, 20]);
  return lines;
})();

const LINE_MASKS = LINES.map((cells) => cells.reduce((m, i) => m | bit(i), 0));

/** Indexes (0..11) into LINES of every completed line. FREE always counts as marked. */
export function completedLines(marks: number): number[] {
  const m = marks | FREE_BIT;
  const out: number[] = [];
  LINE_MASKS.forEach((lm, i) => {
    if ((m & lm) === lm) out.push(i);
  });
  return out;
}

export function firstCompletedLine(marks: number): number | null {
  const lines = completedLines(marks);
  return lines.length ? lines[0]! : null;
}

export function isValidCell(cell: number): boolean {
  return Number.isInteger(cell) && cell >= 0 && cell < CELLS && cell !== FREE_INDEX;
}

export function setCell(marks: number, cell: number, marked: boolean): number {
  const m = marked ? marks | bit(cell) : marks & ~bit(cell);
  return m | FREE_BIT;
}

export function isMarked(marks: number, cell: number): boolean {
  return (marks & bit(cell)) !== 0;
}

/** Number of marked cells, not counting FREE. */
export function countMarks(marks: number): number {
  let n = 0;
  for (let i = 0; i < CELLS; i++) if (i !== FREE_INDEX && isMarked(marks, i)) n++;
  return n;
}
