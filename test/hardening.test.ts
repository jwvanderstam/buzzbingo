import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { clientNetwork } from "../src/lib/ip";
import { BODY_MAX, MAX_PLAYERS, MAX_TAPS } from "../src/limits";
import { purge } from "../src/services/housekeeping";
import { Browser, join, mark, newGameday, ORIGIN, seedWords, state } from "./helpers";

beforeAll(() => seedWords());

const wrongCodes = (code: string, n: number) =>
  Array.from({ length: n }, (_, i) => String((Number(code) + 1 + i) % 10000).padStart(4, "0"));

describe("limits hold under parallel requests", () => {
  it("a burst of wrong codes from one IP gets 5 answers, not one per request", async () => {
    const { gid, code } = await newGameday();
    const b = new Browser();
    const res = await Promise.all(wrongCodes(code, 200).map((c) => b.req(`/g/${gid}/code`, { form: { code: c } })));
    expect(res.filter((r) => r.status === 400).length).toBe(5);
    expect(res.filter((r) => r.status === 429).length).toBe(195);
  });

  it("a distributed burst never gets more than 100 guesses before the lock", async () => {
    const { gid, code } = await newGameday();
    const res = await Promise.all(
      wrongCodes(code, 300).map((c) => new Browser().req(`/g/${gid}/code`, { form: { code: c } })),
    );
    expect(res.filter((r) => r.status === 400).length).toBe(100);
    expect(res.filter((r) => r.status === 423).length).toBe(200);
  });

  it("parallel admin logins from one IP stop at 10", async () => {
    const b = new Browser();
    const res = await Promise.all(Array.from({ length: 60 }, () => b.req("/admin/login", { form: { token: "nope" } })));
    expect(res.filter((r) => r.status === 401).length).toBe(10);
  });

  it("parallel word suggestions from one player stop at 5", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    const res = await Promise.all(
      Array.from({ length: 20 }, (_, i) => a.req(`/g/${gid}/api/words`, { json: { text: `burst ${i}` } })),
    );
    expect(res.filter((r) => r.status === 201).length).toBe(5);
  });

  it("a full office typing the right code at once all get in, also after a few typos", async () => {
    const { gid, code } = await newGameday();
    for (const c of wrongCodes(code, 4)) await new Browser("192.0.2.1").req(`/g/${gid}/code`, { form: { code: c } });
    const res = await Promise.all(
      Array.from({ length: 40 }, () => new Browser("192.0.2.1").req(`/g/${gid}/code`, { form: { code } })),
    );
    expect(res.every((r) => r.status === 303)).toBe(true);
  });
});

describe("rate limits apply to networks", () => {
  it("groups IPv6 by /64 and leaves IPv4 whole", () => {
    expect(clientNetwork("203.0.113.9")).toBe("203.0.113.9");
    expect(clientNetwork("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(clientNetwork("2001:DB8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(clientNetwork("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(clientNetwork("::1")).toBe("0:0:0:0::/64");
    expect(clientNetwork("::ffff:203.0.113.9")).toBe("203.0.113.9");
    for (const bad of ["unknown", "1::2::3", "1:2:3", "zz::1"]) expect(clientNetwork(bad)).toBe(bad);
  });

  it("changing address inside one IPv6 /64 doesn't reset the wrong-code limit", async () => {
    const { gid, code } = await newGameday();
    const codes = wrongCodes(code, 6);
    const statuses: number[] = [];
    for (const [i, c] of codes.entries()) {
      statuses.push((await new Browser(`2001:db8:7:7::${i + 1}`).req(`/g/${gid}/code`, { form: { code: c } })).status);
    }
    expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
  });
});

describe("caps on stored data", () => {
  it("refuses a player over the cap; removing someone makes room", async () => {
    const { gid, code } = await newGameday();
    await env.DB.batch(
      Array.from({ length: MAX_PLAYERS }, (_, i) =>
        env.DB.prepare(
          "INSERT INTO players (id, gameday_id, nickname, nickname_norm, token_hash, card_json, created_at) VALUES (?1, ?2, ?1, ?1, ?1, '[]', 0)",
        ).bind(`${gid}-${i}`, gid),
      ),
    );
    const b = new Browser();
    await b.req(`/g/${gid}/code`, { form: { code } });
    const full = await b.req(`/g/${gid}/join`, { form: { nickname: "Late" } });
    expect(full.status).toBe(409);
    expect(await full.text()).toContain("full");
    const v = await env.DB.prepare("SELECT version FROM gamedays WHERE id = ?1").bind(gid).first("version");
    expect(v).toBe(0); // a refused join doesn't make everyone refetch
    await env.DB.prepare("UPDATE players SET removed_at = 1 WHERE id = ?1").bind(`${gid}-0`).run();
    expect((await b.req(`/g/${gid}/join`, { form: { nickname: "Late" } })).status).toBe(303);
  });

  it("stops a player at the tap limit without touching the card", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    await env.DB.prepare("UPDATE players SET taps = ?2 WHERE gameday_id = ?1")
      .bind(gid, MAX_TAPS - 1)
      .run();
    expect((await mark(a, gid, 0)).status).toBe(200);
    expect((await mark(a, gid, 1)).status).toBe(429);
    expect((await state(a, gid)).body.me.markCount).toBe(1);
  });

  it("refuses request bodies over the limit", async () => {
    const big = "x".repeat(BODY_MAX + 1);
    expect((await new Browser().req("/gamedays", { form: { words: big } })).status).toBe(413);
  });

  it("answers a malformed form with a 4xx, not a crash", async () => {
    const { gid } = await newGameday();
    const res = await new Browser().req(`/g/${gid}/code`, {
      method: "POST",
      headers: { "content-type": "multipart/form-data" },
    });
    expect(res.status).toBe(400);
  });
});

describe("join proof and removal", () => {
  it("a new join code also cuts off people who already passed the old one", async () => {
    const { gid, code, host } = await newGameday();
    const b = new Browser();
    expect((await b.req(`/g/${gid}/code`, { form: { code } })).status).toBe(303);
    await host.req(`/g/${gid}/host/code`, { form: {} });
    // Even when the renewed code happens to be the same four digits.
    await env.DB.prepare("UPDATE gamedays SET join_code = ?2 WHERE id = ?1").bind(gid, code).run();
    await b.req(`/g/${gid}/join`, { form: { nickname: "Stale" } });
    expect(await env.DB.prepare("SELECT 1 FROM players WHERE gameday_id = ?1").bind(gid).first()).toBeNull();
  });

  it("a removed player can no longer follow the game or read the results", async () => {
    const { gid, code, host } = await newGameday();
    const a = await join(gid, code, "Ann");
    const b = await join(gid, code, "Ben");
    await mark(b, gid, 0);
    const pid = (
      await env.DB.prepare("SELECT id FROM players WHERE gameday_id = ?1 AND nickname = 'Ann'").bind(gid).first<any>()
    ).id;
    await host.req(`/g/${gid}/host/players/${pid}/remove`, { form: {} });
    const { body } = await state(a, gid);
    expect(body).toMatchObject({ me: { removed: true }, leaderboard: [], feed: [] });
    await host.req(`/g/${gid}/host/end`, { form: {} });
    expect((await a.req(`/g/${gid}/results`)).status).toBe(403);
    expect((await b.req(`/g/${gid}/results`)).status).toBe(200);
  });

  it("the poll doesn't tell strangers whether a version is current", async () => {
    const { gid } = await newGameday();
    expect((await new Browser().req(`/g/${gid}/api/state?v=0`)).status).toBe(401);
  });
});

describe("text that deceives", () => {
  it("rejects look-alike nicknames made with invisible or full-width characters", async () => {
    const { gid, code } = await newGameday();
    await join(gid, code, "Ann");
    const b = new Browser();
    await b.req(`/g/${gid}/code`, { form: { code } });
    for (const nickname of ["Ann\u200b", "A\u2060nn", "\uff21nn"]) {
      expect((await b.req(`/g/${gid}/join`, { form: { nickname } })).status).toBe(409);
    }
    for (const nickname of ["\u202eevil", "\u200b\u200d", "\u3164"]) {
      expect((await b.req(`/g/${gid}/join`, { form: { nickname } })).status).toBe(400);
    }
    expect((await b.req(`/g/${gid}/join`, { form: { nickname: "Zoë 👩‍💻" } })).status).toBe(303);
  });
});

describe("admin session", () => {
  const login = async () => {
    const b = new Browser();
    const res = await b.req("/admin/login", { form: { token: env.ADMIN_TOKEN } });
    return { b, setCookie: res.headers.get("set-cookie")! };
  };
  const cookieHeader = (b: Browser) => ({ cookie: `__Host-admin=${b.cookie("__Host-admin")}` });
  const isIn = async (headers: Record<string, string>) =>
    (await (await new Browser().req("/admin", { headers })).text()).includes("Word pool");

  it("uses a locked-down cookie that says nothing about the token", async () => {
    const { b, setCookie } = await login();
    expect(setCookie).toMatch(/^__Host-admin=[A-Za-z0-9_-]{22};/);
    for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Max-Age=43200"])
      expect(setCookie).toContain(attr);
    const stored = await env.DB.prepare("SELECT token_hash FROM admin_sessions").all<{ token_hash: string }>();
    expect(stored.results.map((r) => r.token_hash)).not.toContain(b.cookie("__Host-admin"));
  });

  it("signing out revokes a copied cookie", async () => {
    const { b } = await login();
    const copied = cookieHeader(b);
    expect(await isIn(copied)).toBe(true);
    await b.req("/admin/logout", { form: {} });
    expect(await isIn(copied)).toBe(false);
  });

  it("expires on the server, and rotating ADMIN_TOKEN ends every session", async () => {
    const { b } = await login();
    const headers = cookieHeader(b);
    const rotated = await app.request(
      `${ORIGIN}/admin`,
      { headers },
      { ...env, ADMIN_TOKEN: "a-completely-different-admin-token" },
    );
    expect(await rotated.text()).toContain("Admin token");
    await env.DB.prepare("UPDATE admin_sessions SET expires_at = 1").run();
    expect(await isIn(headers)).toBe(false);
  });

  it("a link can't put its own text on the admin page", async () => {
    const { b } = await login();
    const html = await (await b.req("/admin?msg=Call+0900-SCAM&done=Call+0900-SCAM&n=1")).text();
    expect(html).not.toContain("0900");
    expect(await (await b.req("/admin?done=constructor&n=1")).text()).not.toContain("word(s)");
    expect(await (await b.req("/admin?done=approve&n=3")).text()).toContain("Approved 3 word(s).");
  });
});

describe("configuration", () => {
  it("fails closed when a secret is missing", async () => {
    const { gid, code } = await newGameday();
    const post = (path: string, body: string, e: object) =>
      app.request(
        ORIGIN + path,
        { method: "POST", body: new URLSearchParams(body), headers: { origin: ORIGIN } },
        { ...env, RL_NETWORK: undefined, ...e },
      );
    expect((await post(`/g/${gid}/code`, `code=${code}`, { SESSION_SECRET: undefined })).status).toBe(500);
    expect((await post("/admin/login", "token=", { ADMIN_TOKEN: "" })).status).toBe(401);
  });

  it("flood brake answers 429 before touching the database", async () => {
    const res = await app.request(`${ORIGIN}/`, {}, {
      ...env,
      DB: undefined,
      RL_NETWORK: { limit: async () => ({ success: false }) },
    } as any);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("sends the full set of security headers and keeps game pages out of search engines", async () => {
    const { gid } = await newGameday();
    const h = (await new Browser().req(`/g/${gid}`)).headers;
    expect(h.get("strict-transport-security")).toContain("max-age=31536000");
    expect(h.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(h.get("permissions-policy")).toContain("camera=()");
    expect(h.get("x-robots-tag")).toBe("noindex");
    expect(h.get("cache-control")).toBe("no-store");
  });
});

describe("housekeeping", () => {
  it("forgets who suggested a word after 30 days, and drops expired admin sessions", async () => {
    const now = Date.now();
    const old = now - 31 * 24 * 60 * 60 * 1000;
    const add = (text: string, at: number) =>
      env.DB.prepare(
        "INSERT INTO words (text, text_norm, status, submitted_by, created_at) VALUES (?1, ?1, 'pending', 'Ann', ?2)",
      ).bind(text, at);
    await env.DB.batch([
      add("old one", old),
      add("new one", now),
      env.DB.prepare("INSERT INTO admin_sessions VALUES ('gone', ?1)").bind(now - 1),
    ]);
    await purge(env.DB, now);
    const { results } = await env.DB.prepare(
      "SELECT text, submitted_by FROM words WHERE text IN ('old one', 'new one') ORDER BY text",
    ).all();
    expect(results).toEqual([
      { text: "new one", submitted_by: "Ann" },
      { text: "old one", submitted_by: null },
    ]);
    expect(await env.DB.prepare("SELECT 1 FROM admin_sessions WHERE token_hash = 'gone'").first()).toBeNull();
  });
});
