import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { ErrorResponse, ResumeResponse } from "../contract";
import { isActive } from "../domain/clock";
import {
  COOKIE,
  clearGamedayCookie,
  currentPlayer,
  hasJoinOk,
  isHost,
  setGamedayCookie,
  setJoinOk,
} from "../http/auth";
import { clientKey } from "../http/client-key";
import type { AppEnv } from "../http/context";
import { codeSchema, firstError, formField, jsonField, nicknameSchema } from "../http/validate";
import { RATE_LIMITS } from "../limits";
import { GameError } from "../services/errors";
import { isHostToken } from "../services/gamedays";
import { checkJoinCode, isCodeLocked, joinGameday } from "../services/joining";
import { playerByToken } from "../services/players";
import { CodePage, NicknamePage, ResumePage, WelcomePage } from "../views/join";
import { ended, GAMEDAY_PATH, gamedayId, gamedayUrl, loadGameday, locked, notFound } from "./gameday";

/** Getting into a gameday: code, nickname, personal link, and coming back with that link. */
export const join = new Hono<AppEnv>();

join.post(`${GAMEDAY_PATH}/code`, async (c) => {
  const g = await loadGameday(c);
  if (!g) return notFound(c);
  const now = Date.now();
  if (!isActive(g, now)) return ended(c);
  if (isCodeLocked(g)) return locked(c);

  const refuse = (error: string, status: 400 | 429) => c.html(<CodePage gid={g.id} error={error} />, status);
  const key = `code:${g.id}:${await clientKey(c)}`;
  const parsed = codeSchema.safeParse(await formField(c.req, "code"));
  if (!parsed.success) return refuse(firstError(parsed.error), 400);
  switch (await checkJoinCode(c.env.DB, g.id, parsed.data, key, RATE_LIMITS.wrongCode, now)) {
    case "locked":
      return locked(c);
    case "limited":
      return refuse("Too many wrong codes. Wait 10 minutes and try again.", 429);
    case "wrong":
      return refuse("That code is not right.", 400);
    case "ok":
      await setJoinOk(c, g, now);
      return c.redirect(`/g/${g.id}`, 303);
  }
});

join.post(`${GAMEDAY_PATH}/join`, async (c) => {
  const g = await loadGameday(c);
  if (!g) return notFound(c);
  const now = Date.now();
  if (!isActive(g, now)) return ended(c);
  const existing = await currentPlayer(c, g.id);
  if (existing && existing.removed_at === null) return c.redirect(`/g/${g.id}`, 303);
  if (!(await isHost(c, g)) && !(await hasJoinOk(c, g, now))) return c.redirect(`/g/${g.id}`, 303);

  const nickname = await formField(c.req, "nickname");
  const refuse = (error: string, status: 400 | 409) =>
    c.html(<NicknamePage gid={g.id} value={nickname} error={error} />, status);
  const parsed = nicknameSchema.safeParse(nickname);
  if (!parsed.success) return refuse(firstError(parsed.error), 400);
  try {
    const { token } = await joinGameday(c.env.DB, g, parsed.data, now);
    setGamedayCookie(c, COOKIE.player, token, g.id);
    clearGamedayCookie(c, COOKIE.join, g.id);
    return c.redirect(`/g/${g.id}/welcome`, 303);
  } catch (e) {
    if (e instanceof GameError && (e.code === "nickname_taken" || e.code === "full")) return refuse(e.message, 409);
    if (e instanceof GameError && e.code === "ended") return ended(c);
    throw e;
  }
});

join.get(`${GAMEDAY_PATH}/welcome`, async (c) => {
  const gid = gamedayId(c);
  const player = await currentPlayer(c, gid);
  if (!player) return c.redirect(`/g/${gid}`, 303);
  const resumeUrl = `${gamedayUrl(c, gid)}/resume#p.${getCookie(c, COOKIE.player)}`;
  return c.html(<WelcomePage gid={gid} nickname={player.nickname} resumeUrl={resumeUrl} />);
});

join.get(`${GAMEDAY_PATH}/resume`, (c) => c.html(<ResumePage gid={gamedayId(c)} />));

/** Exchange the token from a personal link ("p.") or host recovery link ("h.") for its cookie. */
join.post(`${GAMEDAY_PATH}/resume`, async (c) => {
  const g = await loadGameday(c);
  if (!g) return c.json({ error: "Gameday not found." } satisfies ErrorResponse, 404);
  const value = await jsonField(c.req, "token");
  const kind = value.slice(0, 2);
  const token = value.slice(2);
  if (kind === "p." && (await playerByToken(c.env.DB, token, g.id))) {
    setGamedayCookie(c, COOKIE.player, token, g.id);
    return c.json({ redirect: `/g/${g.id}` } satisfies ResumeResponse);
  }
  if (kind === "h." && (await isHostToken(g, token))) {
    setGamedayCookie(c, COOKIE.host, token, g.id);
    return c.json({ redirect: `/g/${g.id}/host` } satisfies ResumeResponse);
  }
  return c.json({ error: "This link is not valid." } satisfies ErrorResponse, 400);
});
