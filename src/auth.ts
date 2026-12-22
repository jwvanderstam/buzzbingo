import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Env } from "./env";
import { type GamedayRow, type PlayerRow, Q } from "./db";
import { clientNetwork } from "./lib/ip";
import { hmacHex, newToken, safeEqual, sha256Hex, signValue, TOKEN_RE, verifySigned } from "./lib/tokens";

export type Ctx = Context<{ Bindings: Env }>;

const DAY = 24 * 60 * 60;
export const COOKIE = { player: "p", host: "h", join: "j", admin: "__Host-admin" } as const;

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

// Short-lived proof that the join code was entered correctly (step 1 -> step 2). Bound to the
// code's epoch, so a new code also cuts off people who passed step 1 with the old one.
const JOIN_TTL_SEC = 10 * 60;
export async function setJoinOk(c: Ctx, g: GamedayRow, now: number) {
  const v = await signValue(c.env.SESSION_SECRET, `join-${g.id}`, now + JOIN_TTL_SEC * 1000, String(g.code_epoch));
  setGamedayCookie(c, COOKIE.join, v, g.id, JOIN_TTL_SEC);
}
export const hasJoinOk = (c: Ctx, g: GamedayRow, now: number) =>
  verifySigned(c.env.SESSION_SECRET, getCookie(c, COOKIE.join), `join-${g.id}`, now, String(g.code_epoch));

// Admin session: a random token, stored only as HMAC(ADMIN_TOKEN, token). Signing out deletes the
// row, and rotating ADMIN_TOKEN invalidates every session. `__Host-` needs Path=/.
const ADMIN_TTL_SEC = 12 * 60 * 60;
const adminCookie = { httpOnly: true, secure: true, sameSite: "Strict", path: "/" } as const;
const adminKey = (c: Ctx, token: string) => hmacHex(c.env.ADMIN_TOKEN, `admin-session:${token}`);

export async function setAdminSession(c: Ctx, now: number) {
  const token = newToken();
  await c.env.DB.prepare(Q.insertAdminSession).bind(await adminKey(c, token), now + ADMIN_TTL_SEC * 1000).run();
  setCookie(c, COOKIE.admin, token, { ...adminCookie, maxAge: ADMIN_TTL_SEC });
}
export async function clearAdminSession(c: Ctx) {
  const token = getCookie(c, COOKIE.admin);
  if (c.env.ADMIN_TOKEN && token && TOKEN_RE.test(token)) {
    await c.env.DB.prepare(Q.deleteAdminSession).bind(await adminKey(c, token)).run();
  }
  deleteCookie(c, COOKIE.admin, adminCookie);
}
export async function isAdmin(c: Ctx, now: number): Promise<boolean> {
  const token = getCookie(c, COOKIE.admin);
  if (!c.env.ADMIN_TOKEN || !token || !TOKEN_RE.test(token)) return false;
  return (await c.env.DB.prepare(Q.adminSession).bind(await adminKey(c, token), now).first()) !== null;
}

/** Rate-limit key part for the client's network: salted hash, never the raw address. */
export async function ipKey(c: Ctx): Promise<string> {
  const ip = clientNetwork(c.req.header("cf-connecting-ip") ?? "unknown");
  return (await hmacHex(c.env.SESSION_SECRET, `ip:${ip}`)).slice(0, 20);
}
