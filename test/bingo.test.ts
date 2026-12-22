import { describe, expect, it } from "vitest";
import {
  completedLines,
  countMarks,
  FREE_BIT,
  FREE_INDEX,
  firstCompletedLine,
  isValidCell,
  LINES,
  setCell,
} from "../src/domain/bingo";

const maskOf = (cells: readonly number[]) => cells.reduce((m, c) => setCell(m, c, true), FREE_BIT);

describe("bingo detection", () => {
  it("has exactly 12 lines of 5 cells", () => {
    expect(LINES).toHaveLength(12);
    for (const l of LINES) expect(l).toHaveLength(5);
  });

  it.each(LINES.map((cells, i) => [i, cells] as const))("line %i completes", (i, cells) => {
    const m = maskOf(cells.filter((c) => c !== FREE_INDEX));
    expect(completedLines(m)).toEqual([i]);
    expect(firstCompletedLine(m)).toBe(i);
  });

  it.each(LINES.map((cells, i) => [i, cells] as const))("line %i with one cell missing is no bingo", (_i, cells) => {
    const missing = cells.find((c) => c !== FREE_INDEX)!;
    const m = maskOf(cells.filter((c) => c !== missing && c !== FREE_INDEX));
    expect(completedLines(m)).toEqual([]);
  });

  it("FREE counts even if the bit was never set", () => {
    // middle row: 10 11 [12] 13 14
    expect(completedLines((1 << 10) | (1 << 11) | (1 << 13) | (1 << 14))).toEqual([2]);
  });

  it("empty card has no bingo, full card has all 12", () => {
    expect(completedLines(FREE_BIT)).toEqual([]);
    expect(completedLines(2 ** 25 - 1)).toHaveLength(12);
  });

  it("setCell toggles and never clears FREE", () => {
    let m = setCell(FREE_BIT, 3, true);
    expect(countMarks(m)).toBe(1);
    m = setCell(m, 3, false);
    expect(countMarks(m)).toBe(0);
    expect(setCell(m, FREE_INDEX, false) & FREE_BIT).toBe(FREE_BIT);
  });

  it("validates cells", () => {
    expect(isValidCell(0)).toBe(true);
    expect(isValidCell(24)).toBe(true);
    expect(isValidCell(12)).toBe(false);
    expect(isValidCell(25)).toBe(false);
    expect(isValidCell(-1)).toBe(false);
    expect(isValidCell(1.5)).toBe(false);
  });
});
