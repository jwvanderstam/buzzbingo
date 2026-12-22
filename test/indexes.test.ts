import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { Q } from "../src/db/queries";

async function fullScans(sql: string) {
  const params = Math.max(0, ...[...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])));
  const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .bind(...Array.from({ length: params }, () => null))
    .all<{ detail: string }>();
  const details = results.map((r) => r.detail);
  return { details, scans: details.filter((d) => /^SCAN \w+$/.test(d)) };
}

describe("every query is index-backed", () => {
  it("control: the check detects a full table scan", async () => {
    expect((await fullScans("SELECT * FROM words WHERE text = ?1")).scans).toEqual(["SCAN words"]);
  });

  for (const [name, sql] of Object.entries(Q)) {
    it(name, async () => {
      const { details, scans } = await fullScans(sql);
      expect(scans, details.join(" | ")).toEqual([]);
    });
  }
});
