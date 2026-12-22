import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { purge } from "../src/services/housekeeping";
import { Browser, expire, join, mark, newGameday, seedWords, state } from "./helpers";

beforeAll(() => seedWords());

describe("expiry (enforced per request, no cron)", () => {
  it("after 24h taps are rejected and results stay viewable", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    await mark(a, gid, 0);
    await expire(gid);

    const res = await mark(a, gid, 1);
    expect(res.status).toBe(409);
    expect(((await res.json()) as any).code).toBe("ended");
    // also undo is rejected
    expect((await mark(a, gid, 0, false)).status).toBe(409);

    const { body } = await state(a, gid);
    expect(body.active).toBe(false);
    expect(body.leaderboard[0]).toMatchObject({ nickname: "Ann", markCount: 1 });
    const page = await (await a.req(`/g/${gid}`)).text();
    expect(page).toContain('class="card"');
    expect(page).toMatch(/data-cell="1"[^>]*disabled/);
  });

  it("blocks joining and suggesting after expiry", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    await expire(gid);
    expect((await a.req(`/g/${gid}/api/words`, { json: { text: "late word" } })).status).toBe(409);
    const b = new Browser();
    expect((await b.req(`/g/${gid}`)).status).toBe(410);
    expect((await b.req(`/g/${gid}/code`, { form: { code } })).status).toBe(410);
  });

  it("host can end the game early", async () => {
    const { gid, code, host } = await newGameday();
    const a = await join(gid, code, "Ann");
    expect((await host.req(`/g/${gid}/host/end`, { form: {} })).status).toBe(303);
    expect((await mark(a, gid, 0)).status).toBe(409);
    const g = await env.DB.prepare("SELECT ended_at FROM gamedays WHERE id = ?1").bind(gid).first<any>();
    expect(g.ended_at).toBeTypeOf("number");
  });

  it("daily purge removes gamedays older than 30 days with their players and events", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    await mark(a, gid, 0);
    await env.DB.prepare("UPDATE gamedays SET created_at = ?2 WHERE id = ?1")
      .bind(gid, Date.now() - 31 * 86400000)
      .run();
    const { gid: keep } = await newGameday();
    await purge(env.DB, Date.now());
    expect(await env.DB.prepare("SELECT 1 FROM gamedays WHERE id = ?1").bind(gid).first()).toBeNull();
    expect(await env.DB.prepare("SELECT 1 FROM players WHERE gameday_id = ?1").bind(gid).first()).toBeNull();
    expect(await env.DB.prepare("SELECT 1 FROM events WHERE gameday_id = ?1").bind(gid).first()).toBeNull();
    expect(await env.DB.prepare("SELECT 1 FROM gamedays WHERE id = ?1").bind(keep).first()).not.toBeNull();
  });
});
