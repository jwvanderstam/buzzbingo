import { Hono } from "hono";
import type { ErrorResponse, HostStateResponse, MarkResponse, StateResponse, SuggestResponse } from "../contract";
import { isActive } from "../domain/clock";
import { currentPlayer, isHost } from "../http/auth";
import type { AppEnv, Ctx } from "../http/context";
import { firstError, jsonField, markSchema, readJson, wordSchema } from "../http/validate";
import { RATE_LIMITS } from "../limits";
import { boardState } from "../services/board";
import { GameError, type GameErrorCode } from "../services/errors";
import { getGamedayStatus } from "../services/gamedays";
import { isCodeLocked } from "../services/joining";
import { setMark } from "../services/marks";
import { allow } from "../services/ratelimit";
import { suggestWord } from "../services/words";
import { GAMEDAY_PATH, gamedayId, loadGameday } from "./gameday";

/** JSON for the browser scripts; the shapes are in contract.ts. */
export const api = new Hono<AppEnv>();

const API_PATH = `${GAMEDAY_PATH}/api`;

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503;
const refuse = (c: Ctx, error: string, status: ErrorStatus) => c.json({ error } satisfies ErrorResponse, status);

const GAME_ERROR_STATUS: Record<GameErrorCode, ErrorStatus> = {
  too_few_words: 400,
  ended: 409,
  removed: 403,
  nickname_taken: 409,
  conflict: 409,
  full: 409,
  tap_limit: 429,
};

/** The last feed entry the client already has. */
const afterParam = (c: Ctx) => Math.max(0, Number.parseInt(c.req.query("after") ?? "0", 10) || 0);

/** Poll. If the client's version is current: 304 after two single-row reads (player, version). */
api.get(`${API_PATH}/state`, async (c) => {
  const gid = gamedayId(c);
  const g = await getGamedayStatus(c.env.DB, gid);
  if (!g) return refuse(c, "Gameday not found.", 404);
  const me = await currentPlayer(c, gid);
  if (!me) return refuse(c, "Not a player in this gameday.", 401);
  if (c.req.query("v") === String(g.version)) return c.body(null, 304);
  // Someone the host removed learns only that; the game itself is no longer theirs to follow.
  const board = me.removed_at === null ? await boardState(c.env.DB, gid, afterParam(c)) : { leaderboard: [], feed: [] };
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
  } satisfies StateResponse);
});

/**
 * Host screen poll: same 304 contract as /state, plus the join code and lock state. Wrong codes
 * don't bump the gameday version, so the lock state is part of this endpoint's version string.
 */
api.get(`${API_PATH}/host`, async (c) => {
  const g = await loadGameday(c);
  if (!g) return refuse(c, "Gameday not found.", 404);
  if (!(await isHost(c, g))) return refuse(c, "Host only.", 403);
  const locked = isCodeLocked(g);
  const version = `${g.version}${locked ? "L" : ""}`;
  if (c.req.query("v") === version) return c.body(null, 304);
  return c.json({
    version,
    endsAt: g.ends_at,
    endedAt: g.ended_at,
    active: isActive(g, Date.now()),
    code: g.join_code,
    locked,
    ...(await boardState(c.env.DB, g.id, afterParam(c))),
  } satisfies HostStateResponse);
});

api.post(`${API_PATH}/mark`, async (c) => {
  const me = await currentPlayer(c, gamedayId(c));
  if (!me) return refuse(c, "Not a player in this gameday.", 401);
  if (c.env.RL_PLAYER && !(await c.env.RL_PLAYER.limit({ key: me.id })).success) {
    return refuse(c, "Slow down a little and tap again.", 429);
  }
  const parsed = markSchema.safeParse(await readJson(c.req));
  if (!parsed.success) return refuse(c, "Invalid cell.", 400);
  try {
    const { player, newBingo } = await setMark(c.env.DB, me, parsed.data.cell, parsed.data.marked, Date.now());
    return c.json({
      marks: player.marks,
      markCount: player.mark_count,
      bingoAt: player.first_bingo_at,
      bingoLine: player.first_bingo_line,
      newBingo,
    } satisfies MarkResponse);
  } catch (e) {
    if (e instanceof GameError)
      return c.json({ error: e.message, code: e.code } satisfies ErrorResponse, GAME_ERROR_STATUS[e.code]);
    throw e;
  }
});

api.post(`${API_PATH}/words`, async (c) => {
  const gid = gamedayId(c);
  const me = await currentPlayer(c, gid);
  if (!me) return refuse(c, "Not a player in this gameday.", 401);
  if (me.removed_at !== null) return refuse(c, "You were removed from this gameday.", 403);
  const now = Date.now();
  const g = await getGamedayStatus(c.env.DB, gid);
  if (!g || !isActive(g, now)) return refuse(c, "This gameday has ended.", 409);

  const parsed = wordSchema.safeParse(await jsonField(c.req, "text"));
  if (!parsed.success) return refuse(c, firstError(parsed.error), 400);
  if (!(await allow(c.env.DB, `word:${me.id}`, RATE_LIMITS.word, now))) {
    return refuse(c, "You've suggested a lot of words. Try again in a few minutes.", 429);
  }
  const word = parsed.data;
  switch (await suggestWord(c.env.DB, word, me.nickname, now)) {
    case "pending":
      return c.json(
        { status: "pending", message: `Thanks! "${word}" is waiting for review.` } satisfies SuggestResponse,
        201,
      );
    case "exists":
      return c.json({ status: "exists", message: `"${word}" is already known.` } satisfies SuggestResponse);
    case "full":
      return refuse(c, "The review list is full right now. Try again another day.", 503);
  }
});
