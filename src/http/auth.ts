import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { GamedayRow, PlayerRow } from "../db/rows";
import { signValue, verifySigned } from "../lib/tokens";
import { ADMIN_TTL_SEC, createAdminSession, deleteAdminSession, isAdminSession } from "../services/admin-sessions";
import { isHostToken } from "../services/gamedays";
import { playerByToken } from "../services/players";
import type { Ctx } from "./context";

// ---- Players and hosts: one cookie each, visible only to their own gameday ----

export const COOKIE = { player: "p", host: "h", join: "j", admin: "__Host-admin" } as const;
type GamedayCookie = typeof COOKIE.player | typeof COOKIE.host | typeof COOKIE.join;

const GAMEDAY_COOKIE_TTL_SEC = 31 * 24 * 60 * 60;
const gamedayCookie = (gid: string) => ({ httpOnly: true, secure: true, sameSite: "Lax", path: `/g/${gid}` }) as const;

export function setGamedayCookie(
  c: Ctx,
  name: GamedayCookie,
  value: string,
  gid: string,
  maxAge = GAMEDAY_COOKIE_TTL_SEC,
) {
  setCookie(c, name, value, { ...gamedayCookie(gid), maxAge });
}
export function clearGamedayCookie(c: Ctx, name: GamedayCookie, gid: string) {
  deleteCookie(c, name, gamedayCookie(gid));
}

/** The player whose cookie is presented, if it belongs to this gameday. */
export async function currentPlayer(c: Ctx, gid: string): Promise<PlayerRow | null> {
  const token = getCookie(c, COOKIE.player);
  return token ? playerByToken(c.env.DB, token, gid) : null;
}

export const isHost = (c: Ctx, g: GamedayRow) => isHostToken(g, getCookie(c, COOKIE.host));

// ---- Join proof ----

// Short-lived proof that the join code was entered correctly (step 1 -> step 2). Bound to the
// code's epoch, so a new code also cuts off people who passed step 1 with the old one.
const JOIN_TTL_SEC = 10 * 60;

export async function setJoinOk(c: Ctx, g: GamedayRow, now: number) {
  const v = await signValue(c.env.SESSION_SECRET, `join-${g.id}`, now + JOIN_TTL_SEC * 1000, String(g.code_epoch));
  setGamedayCookie(c, COOKIE.join, v, g.id, JOIN_TTL_SEC);
}
export const hasJoinOk = (c: Ctx, g: GamedayRow, now: number) =>
  verifySigned(c.env.SESSION_SECRET, getCookie(c, COOKIE.join), `join-${g.id}`, now, String(g.code_epoch));

// ---- Admin ----

// The `__Host-` prefix needs Path=/.
const adminCookie = { httpOnly: true, secure: true, sameSite: "Strict", path: "/" } as const;

export async function signInAdmin(c: Ctx, now: number) {
  const token = await createAdminSession(c.env.DB, c.env.ADMIN_TOKEN, now);
  setCookie(c, COOKIE.admin, token, { ...adminCookie, maxAge: ADMIN_TTL_SEC });
}
export async function signOutAdmin(c: Ctx) {
  await deleteAdminSession(c.env.DB, c.env.ADMIN_TOKEN, getCookie(c, COOKIE.admin));
  deleteCookie(c, COOKIE.admin, adminCookie);
}
export const isAdmin = (c: Ctx, now: number) =>
  isAdminSession(c.env.DB, c.env.ADMIN_TOKEN, getCookie(c, COOKIE.admin), now);
