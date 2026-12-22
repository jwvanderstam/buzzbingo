import { env } from "cloudflare:workers";
import { describe, beforeAll, expect, it } from "vitest";
import { gamedayResults } from "../src/services/results";
import type { GamedayRow } from "../src/db/rows";
import { Browser, cardOf, join, mark, newGameday, seedWords } from "./helpers";

beforeAll(() => seedWords());

describe("host projector screen", () => {
  it("is host-only and shows the code and QR", async () => {
    const { gid, code, host } = await newGameday();
    const a = await join(gid, code, "Ann");
    expect((await new Browser().req(`/g/${gid}/host/screen`)).status).toBe(403);
    expect((await a.req(`/g/${gid}/host/screen`)).status).toBe(403);
    const res = await host.req(`/g/${gid}/host/screen`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(code);
    expect(html).toContain("<svg");
    expect(html).toContain("/js/host-screen.js");
    expect(await (await host.req(`/g/${gid}/host`)).text()).toContain(`/g/${gid}/host/screen`);
  });

  it("host API: 403 for players, 304 when unchanged, leaderboard and feed after a tap", async () => {
    const { gid, code, host } = await newGameday();
    const a = await join(gid, code, "Ann");
    expect((await a.req(`/g/${gid}/api/host?v=-1`)).status).toBe(403);
    expect((await new Browser().req(`/g/${gid}/api/host?v=-1`)).status).toBe(403);

    const first = (await (await host.req(`/g/${gid}/api/host?v=-1&after=0`)).json()) as any;
    expect(first).toMatchObject({ code, active: true, locked: false });
    expect(first.leaderboard.map((p: any) => p.nickname)).toEqual(["Ann"]);
    expect((await host.req(`/g/${gid}/api/host?v=${first.version}`)).status).toBe(304);

    await mark(a, gid, 0);
    const next = (await (await host.req(`/g/${gid}/api/host?v=${first.version}&after=0`)).json()) as any;
    expect(next.version).not.toBe(first.version);
    expect(next.feed[0]).toMatchObject({ nickname: "Ann", type: "mark" });

    await host.req(`/g/${gid}/host/code`, { form: {} });
    const recoded = (await (await host.req(`/g/${gid}/api/host?v=${next.version}`)).json()) as any;
    expect(recoded.code).not.toBe(code);
  });

  it("host API reports a code lock even though wrong codes don't bump the version", async () => {
    const { gid, host } = await newGameday();
    const first = (await (await host.req(`/g/${gid}/api/host?v=`)).json()) as any;
    expect(first.locked).toBe(false);
    await env.DB.prepare("UPDATE gamedays SET failed_code_attempts = 100 WHERE id = ?1").bind(gid).run();
    const res = await host.req(`/g/${gid}/api/host?v=${first.version}`);
    expect(res.status).toBe(200);
    const next = (await res.json()) as any;
    expect(next.locked).toBe(true);
    expect((await host.req(`/g/${gid}/api/host?v=${next.version}`)).status).toBe(304);
  });
});

describe("results page", () => {
  it("opens only after the game ends, for host and players, not strangers", async () => {
    const { gid, code, host } = await newGameday();
    const a = await join(gid, code, "Ann");
    const b = await join(gid, code, "Ben");
    const words = await cardOf(a, gid);
    for (const cell of [0, 1, 2, 3, 4]) await mark(a, gid, cell);
    const benCard = await cardOf(b, gid);
    const shared = benCard.indexOf(words[0]!);
    if (shared >= 0 && shared !== 12) await mark(b, gid, shared);

    expect((await a.req(`/g/${gid}/results`)).status).toBe(409);
    await host.req(`/g/${gid}/host/end`, { form: {} });

    expect((await new Browser().req(`/g/${gid}/results`)).status).toBe(403);
    const res = await a.req(`/g/${gid}/results`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Most-heard buzzword");
    expect(html).toContain("Ann</strong> got BINGO first");
    expect(html).toContain("<rect");
    if (shared >= 0 && shared !== 12) expect(html).toContain(`<p class="hero-word">${words[0]}</p>`);
    expect((await host.req(`/g/${gid}/results`)).status).toBe(200);
    expect(await (await host.req(`/g/${gid}/host`)).text()).toContain(`/g/${gid}/results`);
  });

  it("flags results as partial when the event log is over the cap", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    for (const cell of [0, 1, 2]) await mark(a, gid, cell);
    const g = (await env.DB.prepare("SELECT * FROM gamedays WHERE id = ?1").bind(gid).first<GamedayRow>())!;
    expect((await gamedayResults(env.DB, g, Date.now())).partial).toBe(false);
    const cut = await gamedayResults(env.DB, g, Date.now(), 2);
    expect(cut.partial).toBe(true);
    expect(cut.activity.buckets.reduce((x, y) => x + y, 0)).toBe(2);
    expect(cut.leaderboard[0]).toMatchObject({ nickname: "Ann", markCount: 3 });
  });

  it("play page shows the results link only once the game is over", async () => {
    const { gid, code, host } = await newGameday();
    const a = await join(gid, code, "Ann");
    expect(await (await a.req(`/g/${gid}`)).text()).toMatch(/id="results-link"[^>]*hidden/);
    await host.req(`/g/${gid}/host/end`, { form: {} });
    expect(await (await a.req(`/g/${gid}`)).text()).not.toMatch(/id="results-link"[^>]*hidden/);
  });
});
