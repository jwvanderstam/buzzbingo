const enc = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomString(bytes: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** 96 bits -> 16 URL-safe chars. Used for gameday and player ids. */
export const newId = () => randomString(12);
/** 128-bit bearer token (player, host). */
export const newToken = () => randomString(16);

export const ID_RE = /^[A-Za-z0-9_-]{16}$/;
export const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;

/** Uniform 4-digit code via rejection sampling. */
export function newJoinCode(): string {
  const buf = new Uint16Array(1);
  const limit = 65536 - (65536 % 10000);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return String(buf[0]! % 10000).padStart(4, "0");
  }
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(s: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

export async function hmacHex(secret: string, msg: string): Promise<string> {
  // An unset secret must stop the request, never sign with an empty (publicly known) key.
  if (!secret) throw new Error("A required secret (SESSION_SECRET or ADMIN_TOKEN) is not set.");
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}

/** Constant-time comparison of two strings (length leak is acceptable: inputs are fixed-length hashes). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * "<payload>.<exp>.<mac>" signed value; payload must not contain dots. `bound` is covered by the
 * MAC but not included in the value: the signature is only valid while `bound` stays the same.
 */
export async function signValue(secret: string, payload: string, exp: number, bound: string): Promise<string> {
  return `${payload}.${exp}.${await hmacHex(secret, `${payload}.${exp}.${bound}`)}`;
}

export async function verifySigned(
  secret: string,
  value: string | undefined,
  payload: string,
  now: number,
  bound: string,
): Promise<boolean> {
  if (!value) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== payload) return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp <= now) return false;
  return safeEqual(parts[2]!, await hmacHex(secret, `${payload}.${parts[1]}.${bound}`));
}
