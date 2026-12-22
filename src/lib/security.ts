import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { ipKey } from "../auth";
import type { Env } from "../env";

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Security headers on every Worker response, no caching of dynamic content. */
export const securityHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set("Content-Security-Policy", CSP);
  h.set("X-Frame-Options", "DENY");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Resource-Policy", "same-origin");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  if (c.req.path !== "/") h.set("X-Robots-Tag", "noindex"); // game links are private
  if (!h.has("Cache-Control")) h.set("Cache-Control", "no-store");
};

/**
 * CSRF: non-GET requests must come from our own origin. Browsers send `Origin: null` on form
 * posts when Referrer-Policy is no-referrer, so `Sec-Fetch-Site: same-origin` is accepted too.
 */
export const sameOrigin: MiddlewareHandler = async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    const fetchSite = c.req.header("sec-fetch-site");
    const ok = origin === new URL(c.req.url).origin || ((!origin || origin === "null") && fetchSite === "same-origin");
    if (!ok) return c.text("Forbidden", 403);
  }
  await next();
};

/** Largest request we accept. The biggest legitimate one is a host's own word list. */
export const BODY_MAX = 200 * 1024;
export const limitBody: MiddlewareHandler = bodyLimit({
  maxSize: BODY_MAX,
  onError: (c) => refuse(c, "That is too much data.", 413),
});

/**
 * Coarse flood brake per network, before any database work. Generous, because a whole office can
 * share one address. Cloudflare counts per location and approximately, so nothing relies on it
 * alone: limits that matter for security are exact and live in D1.
 */
export const floodBrake: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  if (c.env.RL_NETWORK && !(await c.env.RL_NETWORK.limit({ key: await ipKey(c) })).success) {
    c.header("Retry-After", "60");
    return refuse(c, "Too many requests. Wait a minute and try again.", 429);
  }
  await next();
};

const refuse = (c: Context, error: string, status: 413 | 429) =>
  c.req.path.includes("/api/") ? c.json({ error }, status) : c.text(error, status);
