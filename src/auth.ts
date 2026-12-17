import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Env } from "./env";
import { type GamedayRow, type PlayerRow, Q } from "./db";
import { hmacHex, safeEqual, sha256Hex, signValue, TOKEN_RE, verifySigned } from "./lib/tokens";

export type Ctx = Context<{ Bindings: Env }>;

const DAY = 24 * 60 * 60;
export const COOKIE = { player: "p", host: "h", join: "j", admin: "a" } as const;

const base = { httpOnly: true, secure: true, sameSite: "Lax" } as const;
const gamedayPath = (gid: string) => `/g/${gid}`;

export function setGamedayCookie(c: Ctx, name: string, value: string, gid: string, maxAgeSec = 31 * DAY) {
  setCookie(c, name, value, { ...base, path: gamedayPath(gid), maxAge: maxAgeSec });
}
export function clearGamedayCookie(c: Ctx, name: string, gid: string) {
  deleteCookie(c, name, { ...base, path: gamedayPath(gid) });
}

/** The player whose cookie is presented, if it belongs to this gameday. */
export async function currentPlayer(c: Ctx, gid: string): Promise<PlayerRow | null> {
  const token = getCookie(c, COOKIE.player);
  return token ? playerByToken(c.env.DB, token, gid) : null;
}

export async function playerByToken(db: D1Database, token: string, gid: string): Promise<PlayerRow | null> {
  if (!TOKEN_RE.test(token)) return null;
  const p = await db.prepare(Q.playerByToken).bind(await sha256Hex(token)).first<PlayerRow>();
  return p && p.gameday_id === gid ? p : null;
}

export async function isHostToken(g: GamedayRow, token: string | undefined): Promise<boolean> {
  return !!token && TOKEN_RE.test(token) && safeEqual(await sha256Hex(token), g.host_token_hash);
}

export const isHost = (c: Ctx, g: GamedayRow) => isHostToken(g, getCookie(c, COOKIE.host));

// Short-lived proof that the join code was entered correctly (step 1 -> step 2).
const JOIN_TTL_SEC = 10 * 60;
export async function setJoinOk(c: Ctx, gid: string, now: number) {
  const v = await signValue(c.env.SESSION_SECRET, `join-${gid}`, now + JOIN_TTL_SEC * 1000);
  setGamedayCookie(c, COOKIE.join, v, gid, JOIN_TTL_SEC);
}
export const hasJoinOk = (c: Ctx, gid: string, now: number) =>
  verifySigned(c.env.SESSION_SECRET, getCookie(c, COOKIE.join), `join-${gid}`, now);

// Admin session: stateless, signed with ADMIN_TOKEN so rotating the secret logs out.
const ADMIN_TTL_SEC = 30 * DAY;
export async function setAdminSession(c: Ctx, now: number) {
  const v = await signValue(c.env.ADMIN_TOKEN, "admin", now + ADMIN_TTL_SEC * 1000);
  setCookie(c, COOKIE.admin, v, { ...base, path: "/admin", maxAge: ADMIN_TTL_SEC });
}
export const clearAdminSession = (c: Ctx) => deleteCookie(c, COOKIE.admin, { ...base, path: "/admin" });
export const isAdmin = (c: Ctx, now: number) =>
  !!c.env.ADMIN_TOKEN && verifySigned(c.env.ADMIN_TOKEN, getCookie(c, COOKIE.admin), "admin", now);

/** Rate-limit key part for the client IP: salted hash, never the raw address. */
export async function ipKey(c: Ctx): Promise<string> {
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  return (await hmacHex(c.env.SESSION_SECRET, `ip:${ip}`)).slice(0, 20);
}
