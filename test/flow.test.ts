import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { Browser, cardOf, join, mark, newGameday, seedWords, state } from "./helpers";

beforeAll(() => seedWords());

describe("create and join", () => {
  it("creates a gameday with an unguessable id, 4-digit code and 24h window", async () => {
    const { gid, code, host } = await newGameday();
    expect(gid).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(code).toMatch(/^\d{4}$/);
    const g = await env.DB.prepare("SELECT * FROM gamedays WHERE id = ?1").bind(gid).first<any>();
    expect(g.ends_at - g.created_at).toBe(24 * 60 * 60 * 1000);
    expect(JSON.parse(g.pool_snapshot_json).length).toBeGreaterThanOrEqual(24);
    const page = await (await host.req(`/g/${gid}/host`)).text();
    expect(page).toContain(code);
    expect(page).toContain("<svg");
    expect(host.cookie("h")).toBeTruthy();
  });

  it("joins with code + nickname and never sees the code screen again", async () => {
    const { gid, code } = await newGameday();
    const b = new Browser();
    expect(await (await b.req(`/g/${gid}`)).text()).toContain("4-digit code");
    await join(gid, code, "Alice", b);
    const welcome = await (await b.req(`/g/${gid}/welcome`)).text();
    expect(welcome).toContain(`/g/${gid}/resume#p.`);
    const play = await (await b.req(`/g/${gid}`)).text();
    expect(play).toContain('class="card"');
    expect(play).not.toContain("4-digit code");
    const p = b.cookies.get(`p@/g/${gid}`)!;
    expect(p.path).toBe(`/g/${gid}`);
  });

  it("stores only hashes of tokens", async () => {
    const { gid, code } = await newGameday();
    const b = await join(gid, code, "Hasher");
    const row = await env.DB.prepare("SELECT token_hash FROM players WHERE gameday_id = ?1").bind(gid).first<any>();
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.token_hash).not.toContain(b.cookie("p"));
  });

  it("host can join as a player without the code", async () => {
    const { gid, host } = await newGameday();
    expect(await (await host.req(`/g/${gid}`)).text()).toContain("Pick a nickname");
    expect((await host.req(`/g/${gid}/join`, { form: { nickname: "Host" } })).status).toBe(303);
  });

  it("rejects duplicate nicknames case-insensitively and validates length", async () => {
    const { gid, code } = await newGameday();
    await join(gid, code, "Bob");
    const b = new Browser();
    await b.req(`/g/${gid}/code`, { form: { code } });
    expect((await b.req(`/g/${gid}/join`, { form: { nickname: "  bOb " } })).status).toBe(409);
    expect((await b.req(`/g/${gid}/join`, { form: { nickname: "x".repeat(21) } })).status).toBe(400);
    expect((await b.req(`/g/${gid}/join`, { form: { nickname: "   " } })).status).toBe(400);
  });

  it("refuses to create a gameday with fewer than 24 approved words", async () => {
    const { results } = await env.DB.prepare("SELECT id FROM words WHERE status = 'approved'").all<{ id: number }>();
    await env.DB.prepare("UPDATE words SET status = 'pending' WHERE status = 'approved'").run();
    try {
      const res = await new Browser().req("/gamedays", { form: {} });
      expect(res.status).toBe(503);
      expect(await res.text()).toContain("at least 24 approved words");
    } finally {
      await env.DB.batch(
        results.map((r) => env.DB.prepare("UPDATE words SET status = 'approved' WHERE id = ?1").bind(r.id)),
      );
    }
  });

  it("rate-limits gameday creation to 10 per hour per IP", async () => {
    const b = new Browser();
    for (let i = 0; i < 10; i++) expect((await b.req("/gamedays", { form: {} })).status).toBe(303);
    expect((await b.req("/gamedays", { form: {} })).status).toBe(429);
    expect((await new Browser().req("/gamedays", { form: {} })).status).toBe(303);
  });
});

describe("custom words", () => {
  const own = (n: number, prefix = "Own") => Array.from({ length: n }, (_, i) => `${prefix} ${i}`);
  const create = (words: string, b = new Browser()) => b.req("/gamedays", { form: { words } });
  const snapshot = async (res: Response) => {
    const gid = res.headers.get("location")!.split("/")[2]!;
    const g = await env.DB.prepare("SELECT pool_snapshot_json FROM gamedays WHERE id = ?1").bind(gid).first<any>();
    return { gid, pool: JSON.parse(g.pool_snapshot_json) as string[] };
  };

  it("starts a gameday with the host's own words, trimmed and deduplicated", async () => {
    const lines = ["", ...own(24), "  own 3  ", "Own   5", "\t", "  Shipping   it  "];
    const res = await create(lines.join("\r\n"));
    expect(res.status).toBe(303);
    const { gid, pool } = await snapshot(res);
    expect(pool).toEqual([...own(24), "Shipping it"]);
    const row = await env.DB.prepare("SELECT join_code FROM gamedays WHERE id = ?1").bind(gid).first<any>();
    const card = await cardOf(await join(gid, row.join_code, "Ann"), gid);
    expect(card.filter((w) => w !== "FREE").every((w) => pool.includes(w))).toBe(true);
  });

  it("uses the shared word list when the field is blank", async () => {
    const { pool } = await snapshot(await create("  \n\n "));
    expect(pool.some((w) => w.startsWith("Word "))).toBe(true);
  });

  it("works even when the shared list is too small", async () => {
    const { results } = await env.DB.prepare("SELECT id FROM words WHERE status = 'approved'").all<{ id: number }>();
    await env.DB.prepare("UPDATE words SET status = 'pending' WHERE status = 'approved'").run();
    try {
      expect((await create(own(24).join("\n"))).status).toBe(303);
    } finally {
      await env.DB.batch(
        results.map((r) => env.DB.prepare("UPDATE words SET status = 'approved' WHERE id = ?1").bind(r.id)),
      );
    }
  });

  it("escapes the host's words on the card", async () => {
    const res = await create([...own(23), "<b>synergy</b>"].join("\n"));
    const { gid } = await snapshot(res);
    const row = await env.DB.prepare("SELECT join_code FROM gamedays WHERE id = ?1").bind(gid).first<any>();
    const html = await (await (await join(gid, row.join_code, "Ann")).req(`/g/${gid}`)).text();
    expect(html).not.toContain("<b>synergy</b>");
    expect(html).toContain("&lt;b&gt;synergy&lt;/b&gt;");
  });

  it("rejects too few distinct words and keeps what the host typed", async () => {
    const typed = [...own(23), "own 0"].join("\n");
    const res = await create(typed);
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain("You entered 23; add 1 more");
    expect(html).toContain("<details open");
    expect(html).toContain("Own 22");
  });

  it("rejects words that are too long, too many words, and oversized input", async () => {
    let res = await create([...own(24), "x".repeat(41)].join("\n"));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("at most 40 characters");
    res = await create(own(201).join("\n"));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("at most 200 words");
    expect((await create("x\n".repeat(10_001))).status).toBe(400);
    expect((await create(own(200).join("\n"))).status).toBe(303);
  });

  it("does not count rejected lists against the hourly start limit", async () => {
    const b = new Browser();
    for (let i = 0; i < 12; i++) expect((await create("too short", b)).status).toBe(400);
    expect((await create(own(24).join("\n"), b)).status).toBe(303);
  });
});

describe("cards", () => {
  it("are different per player and identical across reloads", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "A");
    const b = await join(gid, code, "B");
    const cardA = await cardOf(a, gid);
    expect(cardA).toHaveLength(25);
    expect(cardA[12]).toBe("FREE");
    expect(await cardOf(a, gid)).toEqual(cardA);
    expect(await cardOf(b, gid)).not.toEqual(cardA);
  });
});

describe("gameplay", () => {
  it("detects bingo server-side and shows it on everyone's leaderboard and feed", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    const b = await join(gid, code, "Ben");
    await mark(b, gid, 0);
    for (const cell of [0, 1, 2, 3]) {
      const r = (await (await mark(a, gid, cell)).json()) as any;
      expect(r.newBingo).toBe(false);
    }
    const r = (await (await mark(a, gid, 4)).json()) as any;
    expect(r.newBingo).toBe(true);
    expect(r.bingoLine).toBe(0);

    const { body } = await state(b, gid);
    expect(body.leaderboard[0].nickname).toBe("Ann");
    expect(body.leaderboard[0].bingoAt).toBeTypeOf("number");
    expect(body.leaderboard[1]).toMatchObject({ nickname: "Ben", markCount: 1, bingoAt: null });
    expect(body.feed[0]).toMatchObject({ nickname: "Ann", type: "bingo" });
    expect(body.feed.some((e: any) => e.type === "mark" && e.nickname === "Ann" && e.word)).toBe(true);
  });

  it("toggling is idempotent, undo works and the first bingo time is kept", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    for (const cell of [5, 6, 7, 8, 9]) await mark(a, gid, cell);
    const first = (await state(a, gid)).body.me.bingoAt;
    expect(first).toBeTypeOf("number");
    let r = (await (await mark(a, gid, 9, false)).json()) as any;
    expect(r.markCount).toBe(4);
    expect(r.bingoAt).toBe(first);
    r = (await (await mark(a, gid, 9, false)).json()) as any; // repeat: no change
    expect(r.markCount).toBe(4);
    const { body } = await state(a, gid);
    expect(body.feed.filter((e: any) => e.type === "unmark")).toHaveLength(1);
    expect(body.feed.filter((e: any) => e.type === "bingo")).toHaveLength(1);
  });

  it("answers 304 when the version is unchanged, and 200 after a change", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    const { body } = await state(a, gid);
    expect((await a.req(`/g/${gid}/api/state?v=${body.version}`)).status).toBe(304);
    await mark(a, gid, 0);
    const next = await a.req(`/g/${gid}/api/state?v=${body.version}`);
    expect(next.status).toBe(200);
    expect(((await next.json()) as any).version).toBeGreaterThan(body.version);
  });

  it("feed returns only events after the given id", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    await mark(a, gid, 0);
    const first = (await state(a, gid)).body.feed[0].id;
    await mark(a, gid, 1);
    const res = await a.req(`/g/${gid}/api/state?v=-1&after=${first}`);
    const body = (await res.json()) as any;
    expect(body.feed).toHaveLength(1);
    expect(body.feed[0].id).toBeGreaterThan(first);
  });

  it("resume link restores the player on a new device", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    const token = a.cookie("p")!;
    const other = new Browser();
    expect((await other.req(`/g/${gid}/resume`, { json: { token: "p.wrong-token-xxxxxxxxx" } })).status).toBe(400);
    const res = await other.req(`/g/${gid}/resume`, { json: { token: `p.${token}` } });
    expect(await res.json()).toEqual({ redirect: `/g/${gid}` });
    expect(await cardOf(other, gid)).toEqual(await cardOf(a, gid));
  });

  it("host recovery link restores host powers", async () => {
    const { gid, host } = await newGameday();
    const other = new Browser();
    expect((await other.req(`/g/${gid}/host`)).status).toBe(403);
    await other.req(`/g/${gid}/resume`, { json: { token: `h.${host.cookie("h")}` } });
    expect((await other.req(`/g/${gid}/host`)).status).toBe(200);
  });
});

describe("word suggestions", () => {
  it("enter as pending, dedupe, and reach only new gamedays after approval", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    const res = await a.req(`/g/${gid}/api/words`, { json: { text: "  Hyper   Converged Synergy " } });
    expect(res.status).toBe(201);
    const dup = (await (
      await a.req(`/g/${gid}/api/words`, { json: { text: "hyper converged synergy" } })
    ).json()) as any;
    expect(dup.status).toBe("exists");
    expect((await a.req(`/g/${gid}/api/words`, { json: { text: "x".repeat(41) } })).status).toBe(400);

    const w = await env.DB.prepare("SELECT * FROM words WHERE text_norm = 'hyper converged synergy'").first<any>();
    expect(w).toMatchObject({ text: "Hyper Converged Synergy", status: "pending", submitted_by: "Ann" });

    const adminB = new Browser();
    await adminB.req("/admin/login", { form: { token: env.ADMIN_TOKEN } });
    expect(await (await adminB.req("/admin?status=pending")).text()).toContain("Hyper Converged Synergy");
    const snapBefore = await env.DB.prepare("SELECT pool_snapshot_json FROM gamedays WHERE id = ?1")
      .bind(gid)
      .first<any>();
    expect(snapBefore.pool_snapshot_json).not.toContain("Hyper Converged Synergy");

    expect(
      (await adminB.req("/admin/words/bulk", { form: { action: "approve", status: "pending", ids: [String(w.id)] } }))
        .status,
    ).toBe(303);
    const { gid: gid2 } = await newGameday();
    const snap2 = await env.DB.prepare("SELECT pool_snapshot_json FROM gamedays WHERE id = ?1").bind(gid2).first<any>();
    expect(snap2.pool_snapshot_json).toContain("Hyper Converged Synergy");
    const snapAfter = await env.DB.prepare("SELECT pool_snapshot_json FROM gamedays WHERE id = ?1")
      .bind(gid)
      .first<any>();
    expect(snapAfter.pool_snapshot_json).toBe(snapBefore.pool_snapshot_json);
  });

  it("rate-limits suggestions to 5 per 10 minutes per player", async () => {
    const { gid, code } = await newGameday();
    const a = await join(gid, code, "Ann");
    for (let i = 0; i < 5; i++)
      expect((await a.req(`/g/${gid}/api/words`, { json: { text: `limit test ${i}` } })).status).toBe(201);
    expect((await a.req(`/g/${gid}/api/words`, { json: { text: "limit test 6" } })).status).toBe(429);
  });
});

describe("admin", () => {
  it("can reject, edit and delete words", async () => {
    await env.DB.prepare(
      "INSERT INTO words (text, text_norm, status, created_at) VALUES ('Admin test', 'admin test', 'pending', 1)",
    ).run();
    const id = (await env.DB.prepare("SELECT id FROM words WHERE text_norm = 'admin test'").first<any>()).id;
    const a = new Browser();
    await a.req("/admin/login", { form: { token: env.ADMIN_TOKEN } });
    await a.req("/admin/words/bulk", { form: { action: "reject", status: "pending", ids: [String(id)] } });
    expect((await env.DB.prepare("SELECT status FROM words WHERE id = ?1").bind(id).first<any>()).status).toBe(
      "rejected",
    );
    await a.req(`/admin/words/${id}`, { form: { text: " Admin  Tested ", status: "rejected" } });
    expect(await env.DB.prepare("SELECT text, text_norm FROM words WHERE id = ?1").bind(id).first()).toEqual({
      text: "Admin Tested",
      text_norm: "admin tested",
    });
    expect((await a.req(`/admin/words/${id}`, { form: { text: "word 1", status: "rejected" } })).status).toBe(409);
    await a.req("/admin/words/bulk", { form: { action: "delete", status: "rejected", ids: [String(id)] } });
    expect(await env.DB.prepare("SELECT 1 FROM words WHERE id = ?1").bind(id).first()).toBeNull();
  });
});
