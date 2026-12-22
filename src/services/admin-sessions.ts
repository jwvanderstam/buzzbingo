import { Q } from "../db/queries";
import { hmacHex, newToken, TOKEN_RE } from "../lib/tokens";

/**
 * Admin sessions: a random token, stored only as HMAC(ADMIN_TOKEN, token). Signing out deletes the
 * row, and rotating ADMIN_TOKEN invalidates every session.
 */
export const ADMIN_TTL_SEC = 12 * 60 * 60;

const storageKey = (adminToken: string, token: string) => hmacHex(adminToken, `admin-session:${token}`);

/** Returns the new session token. */
export async function createAdminSession(db: D1Database, adminToken: string, now: number): Promise<string> {
  const token = newToken();
  await db
    .prepare(Q.insertAdminSession)
    .bind(await storageKey(adminToken, token), now + ADMIN_TTL_SEC * 1000)
    .run();
  return token;
}

export async function deleteAdminSession(db: D1Database, adminToken: string, token: string | undefined): Promise<void> {
  if (!adminToken || !token || !TOKEN_RE.test(token)) return;
  await db
    .prepare(Q.deleteAdminSession)
    .bind(await storageKey(adminToken, token))
    .run();
}

export async function isAdminSession(
  db: D1Database,
  adminToken: string,
  token: string | undefined,
  now: number,
): Promise<boolean> {
  if (!adminToken || !token || !TOKEN_RE.test(token)) return false;
  return (
    (await db
      .prepare(Q.adminSession)
      .bind(await storageKey(adminToken, token), now)
      .first()) !== null
  );
}
