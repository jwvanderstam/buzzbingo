import type { MiddlewareHandler } from "hono";

const CSP = [
  "default-src 'self'",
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
