import { describe, expect, it } from "vitest";
import { GAMEDAY_MS, isActive } from "../src/domain/clock";

describe("expiry", () => {
  const created = 1_000_000;
  const g = { ends_at: created + GAMEDAY_MS, ended_at: null };
  it("is active until exactly 24h after creation", () => {
    expect(isActive(g, created)).toBe(true);
    expect(isActive(g, created + GAMEDAY_MS - 1)).toBe(true);
    expect(isActive(g, created + GAMEDAY_MS)).toBe(false);
  });
  it("is inactive once ended early", () => {
    expect(isActive({ ...g, ended_at: created + 5 }, created + 10)).toBe(false);
  });
});
