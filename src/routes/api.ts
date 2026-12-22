import { Hono } from "hono";
import { currentPlayer, type Ctx, isHost } from "../auth";
import { CODE_LOCK_TOTAL, getGameday, Q } from "../db";
import type { Env } from "../env";
import { boardState, GameError, setMark } from "../game";
import { isActive } from "../lib/clock";
import { allow, LIMITS } from "../lib/ratelimit";
import { normKey } from "../lib/normalize";
import { firstError, markSchema, wordSchema } from "./validate";
import { isValidCell } from "../lib/bingo";

export const api = new Hono<{ Bindings: Env }>();

const G = "/g/:gid{[A-Za-z0-9_-]{16}}/api";
const STATUS: Record<GameError["code"], 400 | 403 | 409 | 429> = {
  too_few_words: 400,
  ended: 409,
  removed: 403,
  nickname_taken: 409,
  conflict: 409,
  full: 409,
  tap_limit: 429,
};
const fail = (c: Ctx, e: unknown) => {
  if (e instanceof GameError) return c.json({ error: e.message, code: e.code }, STATUS[e.code]);
  throw e;
};

/** Poll. If the client's version is current: 304 after two single-row reads (player, version). */
api.get(`${G}/state`, async (c) => {
  const gid = c.req.param("gid")!;
  const g = await c.env.DB.prepare(Q.gamedayVersion)
    .bind(gid)
    .first<{ version: number; ends_at: number; ended_at: number | null }>();
  if (!g) return c.json({ error: "Gameday not found." }, 404);
  const me = await currentPlayer(c, gid);
  if (!me) return c.json({ error: "Not a player in this gameday." }, 401);
  if (c.req.query("v") === String(g.version)) return c.body(null, 304);
  const after = Math.max(0, Number.parseInt(c.req.query("after") ?? "0", 10) || 0);
  // Someone the host removed learns only that; the game itself is no longer theirs to follow.
  const board = me.removed_at === null ? await boardState(c.env.DB, gid, after) : { leaderboard: [], feed: [] };
  return c.json({
    version: g.version,
    endsAt: g.ends_at,
    endedAt: g.ended_at,
    active: isActive(g, Date.now()),
    me: {
      id: me.id,
      removed: me.removed_at !== null,
      marks: me.marks,
      markCount: me.mark_count,
      bingoAt: me.first_bingo_at,
      bingoLine: me.first_bingo_line,
    },
    ...board,
  });
});

/**
 * Host screen poll: same 304 contract as /state, plus the join code and lock state. Wrong codes
 * don't bump the gameday version, so the lock state is part of this endpoint's version string.
 */
api.get(`${G}/host`, async (c) => {
  const g = await getGameday(c.env.DB, c.req.param("gid")!);
  if (!g) return c.json({ error: "Gameday not found." }, 404);
  if (!(await isHost(c, g))) return c.json({ error: "Host only." }, 403);
  const locked = g.failed_code_attempts >= CODE_LOCK_TOTAL;
  const version = `${g.version}${locked ? "L" : ""}`;
  if (c.req.query("v") === version) return c.body(null, 304);
  const after = Math.max(0, Number.parseInt(c.req.query("after") ?? "0", 10) || 0);
  const board = await boardState(c.env.DB, g.id, after);
  return c.json({
    version,
    endsAt: g.ends_at,
    endedAt: g.ended_at,
    active: isActive(g, Date.now()),
    code: g.join_code,
    locked,
    ...board,
  });
});

api.post(`${G}/mark`, async (c) => {
  const gid = c.req.param("gid")!;
  const me = await currentPlayer(c, gid);
  if (!me) return c.json({ error: "Not a player in this gameday." }, 401);
  if (c.env.RL_PLAYER && !(await c.env.RL_PLAYER.limit({ key: me.id })).success) {
    return c.json({ error: "Slow down a little and tap again." }, 429);
  }
  const parsed = markSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success || !isValidCell(parsed.data.cell)) return c.json({ error: "Invalid cell." }, 400);
  try {
    const { player, newBingo } = await setMark(c.env.DB, me, parsed.data.cell, parsed.data.marked, Date.now());
    return c.json({
      marks: player.marks,
      markCount: player.mark_count,
      bingoAt: player.first_bingo_at,
      bingoLine: player.first_bingo_line,
      newBingo,
    });
  } catch (e) {
    return fail(c, e);
  }
});

api.post(`${G}/words`, async (c) => {
  const gid = c.req.param("gid")!;
  const me = await currentPlayer(c, gid);
  if (!me) return c.json({ error: "Not a player in this gameday." }, 401);
  if (me.removed_at !== null) return c.json({ error: "You were removed from this gameday." }, 403);
  const now = Date.now();
  const g = await c.env.DB.prepare(Q.gamedayVersion).bind(gid).first<{ ends_at: number; ended_at: number | null }>();
  if (!g || !isActive(g, now)) return c.json({ error: "This gameday has ended." }, 409);

  const body = (await c.req.json().catch(() => null)) as { text?: unknown } | null;
  const parsed = wordSchema.safeParse(typeof body?.text === "string" ? body.text : "");
  if (!parsed.success) return c.json({ error: firstError(parsed.error) }, 400);

  const { limit, windowMs } = LIMITS.word;
  if (!(await allow(c.env.DB, `word:${me.id}`, limit, windowMs, now))) {
    return c.json({ error: "You've suggested a lot of words. Try again in a few minutes." }, 429);
  }
  const res = await c.env.DB.prepare(Q.insertPendingWord).bind(parsed.data, normKey(parsed.data), me.nickname, now).run();
  if (res.meta.changes === 1) return c.json({ status: "pending", message: `Thanks! "${parsed.data}" is waiting for review.` }, 201);
  if (await c.env.DB.prepare(Q.wordExists).bind(normKey(parsed.data)).first()) {
    return c.json({ status: "exists", message: `"${parsed.data}" is already known.` });
  }
  return c.json({ error: "The review list is full right now. Try again another day." }, 503);
});
