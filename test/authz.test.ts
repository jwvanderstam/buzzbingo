import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, join, mark, newGameday, seedWords, state } from "./helpers";

beforeAll(() => seedWords());

describe("authorisation", () => {
  it("a stranger cannot mark, poll full state or suggest", async () => {
    const { gid } = await newGameday();
    const s = new Browser();
    expect((await mark(s, gid, 0)).status).toBe(401);
    expect((await s.req(`/g/${gid}/api/state?v=-1`)).status).toBe(401);
    expect((await s.req(`/g/${gid}/api/words`, { json: { text: "x" } })).status).toBe(401);
  });

  it("a player can only mark their own card in their own gameday", async () => {
    const g1 = await newGameday();
    const g2 = await newGameday();
    const a = await join(g1.gid, g1.code, "Ann");
    const b = await join(g1.gid, g1.code, "Ben");
    await mark(a, g1.gid, 0);
    expect((await state(b, g1.gid)).body.me.markCount).toBe(0);
    // Ann's token presented to another gameday is rejected.
    const res = await a.req(`/g/${g2.gid}/api/mark`, {
      json: { cell: 1, marked: true },
      headers: { cookie: `p=${a.cookie("p")}` },
    });
    expect(res.status).toBe(401);
  });

  it("rejects invalid cells, including FREE", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    for (const cell of [12, 25, -1, 1.5]) expect((await mark(a, gid, cell)).status).toBe(400);
    expect((await a.req(`/g/${gid}/api/mark`, { json: { cell: "3", marked: true } })).status).toBe(400);
  });

  it("removed players cannot mark and see the removed page", async () => {
    const { gid, code, host } = await newGameday();
    const a = await join(gid, code, "Ann");
    const pid = (await env.DB.prepare("SELECT id FROM players WHERE gameday_id = ?1").bind(gid).first<any>()).id;
    expect((await new Browser().req(`/g/${gid}/host/players/${pid}/remove`, { form: {} })).status).toBe(403);
    expect((await host.req(`/g/${gid}/host/players/${pid}/remove`, { form: {} })).status).toBe(303);
    expect((await mark(a, gid, 0)).status).toBe(403);
    expect((await a.req(`/g/${gid}`)).status).toBe(403);
    const { body } = await state(host.cookie("p") ? host : await join(gid, code, "Hal"), gid);
    expect(body.leaderboard.map((p: any) => p.nickname)).not.toContain("Ann");
  });

  it("only the host can end the game or regenerate the code; a player cookie is not enough", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    expect((await a.req(`/g/${gid}/host`)).status).toBe(403);
    expect((await a.req(`/g/${gid}/host/end`, { form: {} })).status).toBe(403);
    expect((await a.req(`/g/${gid}/host/code`, { form: {} })).status).toBe(403);
    const g = await env.DB.prepare("SELECT join_code, ended_at FROM gamedays WHERE id = ?1").bind(gid).first<any>();
    expect(g).toEqual({ join_code: code, ended_at: null });
  });

  it("joining requires a correct code first", async () => {
    const { gid } = await newGameday();
    const b = new Browser();
    expect((await b.req(`/g/${gid}/join`, { form: { nickname: "Sneaky" } })).status).toBe(303);
    expect(await env.DB.prepare("SELECT 1 FROM players WHERE gameday_id = ?1").bind(gid).first()).toBeNull();
  });

  it("forged join cookies are rejected", async () => {
    const { gid } = await newGameday();
    const b = new Browser();
    const res = await b.req(`/g/${gid}/join`, {
      form: { nickname: "Forger" },
      headers: { cookie: `j=join-${gid}.${Date.now() + 60000}.${"0".repeat(64)}` },
    });
    expect(res.status).toBe(303);
    expect(await env.DB.prepare("SELECT 1 FROM players WHERE gameday_id = ?1").bind(gid).first()).toBeNull();
  });

  it("admin pages require the admin session", async () => {
    const s = new Browser();
    expect(await (await s.req("/admin")).text()).toContain("Admin token");
    expect((await s.req("/admin/words/bulk", { form: { action: "approve", ids: ["1"] } })).status).toBe(403);
    expect((await s.req("/admin/login", { form: { token: "wrong" } })).status).toBe(401);
    expect((await s.req("/admin/login", { form: { token: env.ADMIN_TOKEN } })).status).toBe(303);
    expect(await (await s.req("/admin")).text()).toContain("Word pool");
    // a forged admin cookie is rejected
    const f = new Browser();
    const res = await f.req("/admin/words/bulk", {
      form: { action: "approve", ids: ["1"] },
      headers: { cookie: `__Host-admin=${"A".repeat(22)}` },
    });
    expect(res.status).toBe(403);
  });

  it("rejects cross-origin and origin-less mutations (CSRF)", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    expect((await a.req(`/g/${gid}/api/mark`, { json: { cell: 0, marked: true }, noOrigin: true })).status).toBe(403);
    expect(
      (await a.req(`/g/${gid}/api/mark`, { json: { cell: 0, marked: true }, headers: { origin: "https://evil.test" } }))
        .status,
    ).toBe(403);
    const nullOrigin = (site: string) =>
      a.req(`/g/${gid}/api/mark`, {
        json: { cell: 0, marked: true },
        headers: { origin: "null", "sec-fetch-site": site },
      });
    expect((await nullOrigin("cross-site")).status).toBe(403);
    expect((await nullOrigin("same-origin")).status).toBe(200);
  });

  it("sets security headers", async () => {
    const res = await new Browser().req("/");
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await res.text()).toMatch(/^<!DOCTYPE html>/);
  });

  it("escapes user content in HTML", async () => {
    const { gid, code, host } = await newGameday();
    await join(gid, code, "<script>x</script>");
    const html = await (await host.req(`/g/${gid}/host`)).text();
    expect(html).not.toContain("<script>x</script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
