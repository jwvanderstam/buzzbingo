import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, join, newGameday, seedWords } from "./helpers";

beforeAll(() => seedWords());
const wrong = (code: string) => String((Number(code) + 1) % 10000).padStart(4, "0");

describe("join code rate limiting", () => {
  it("blocks the 6th wrong code from one IP, even if it is correct", async () => {
    const { gid, code } = await newGameday();
    const b = new Browser();
    for (let i = 0; i < 5; i++)
      expect((await b.req(`/g/${gid}/code`, { form: { code: wrong(code) } })).status).toBe(400);
    expect((await b.req(`/g/${gid}/code`, { form: { code: wrong(code) } })).status).toBe(429);
    expect((await b.req(`/g/${gid}/code`, { form: { code } })).status).toBe(429);
    // other IPs and other gamedays are unaffected
    expect((await new Browser().req(`/g/${gid}/code`, { form: { code } })).status).toBe(303);
    const other = await newGameday();
    expect((await b.req(`/g/${other.gid}/code`, { form: { code: other.code } })).status).toBe(303);
  });

  it("the window slides: old attempts expire after 10 minutes", async () => {
    const { gid, code } = await newGameday();
    const b = new Browser();
    for (let i = 0; i < 5; i++) await b.req(`/g/${gid}/code`, { form: { code: wrong(code) } });
    expect((await b.req(`/g/${gid}/code`, { form: { code } })).status).toBe(429);
    await env.DB.prepare("UPDATE rate_events SET at = at - 600001 WHERE key LIKE ?1").bind(`code:${gid}:%`).run();
    expect((await b.req(`/g/${gid}/code`, { form: { code } })).status).toBe(303);
  });

  it("locks code entry after 100 wrong attempts; regenerating the code unlocks", async () => {
    const { gid, code, host } = await newGameday();
    for (let ip = 0; ip < 20; ip++) {
      const b = new Browser();
      for (let i = 0; i < 5; i++) await b.req(`/g/${gid}/code`, { form: { code: wrong(code) } });
    }
    const fresh = new Browser();
    expect((await fresh.req(`/g/${gid}`)).status).toBe(423);
    expect((await fresh.req(`/g/${gid}/code`, { form: { code } })).status).toBe(423);
    expect(await (await host.req(`/g/${gid}/host`)).text()).toContain("locked");

    await host.req(`/g/${gid}/host/code`, { form: {} });
    const g = await env.DB.prepare("SELECT join_code, failed_code_attempts FROM gamedays WHERE id = ?1")
      .bind(gid)
      .first<any>();
    expect(g.failed_code_attempts).toBe(0);
    await join(gid, g.join_code, "Late", fresh);
  });

  it("does not count malformed codes", async () => {
    const { gid } = await newGameday();
    const b = new Browser();
    for (let i = 0; i < 6; i++) expect((await b.req(`/g/${gid}/code`, { form: { code: "12a" } })).status).toBe(400);
  });
});
