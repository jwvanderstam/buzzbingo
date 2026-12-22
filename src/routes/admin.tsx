import { Hono } from "hono";
import { type Ctx, clearAdminSession, ipKey, isAdmin, setAdminSession } from "../auth";
import { Q, type WordRow } from "../db";
import type { Env } from "../env";
import { allow, LIMITS } from "../lib/ratelimit";
import { normKey } from "../lib/normalize";
import { safeEqual, sha256Hex } from "../lib/tokens";
import { AdminLoginPage, AdminWordsPage } from "../views/pages";
import { firstError, formField, readForm, wordSchema } from "./validate";

export const admin = new Hono<{ Bindings: Env }>();

const STATUSES = ["pending", "approved", "rejected"] as const;
type Status = (typeof STATUSES)[number];
const asStatus = (s: unknown): Status => (STATUSES.includes(s as Status) ? (s as Status) : "pending");

admin.use("/admin/*", async (c, next) => {
  c.header("X-Robots-Tag", "noindex");
  await next();
});
admin.use("/admin", async (c, next) => {
  c.header("X-Robots-Tag", "noindex");
  await next();
});

async function renderWords(c: Ctx, status: Status, extra: { message?: string; error?: string } = {}, code: 200 | 400 | 409 = 200) {
  const [words, counts] = await c.env.DB.batch([
    c.env.DB.prepare(Q.wordsByStatus).bind(status),
    c.env.DB.prepare(Q.wordCounts),
  ]);
  const countMap = Object.fromEntries((counts!.results as { status: string; n: number }[]).map((r) => [r.status, r.n]));
  return c.html(<AdminWordsPage status={status} words={words!.results as WordRow[]} counts={countMap} weakToken={c.env.ADMIN_TOKEN.length < MIN_ADMIN_TOKEN} {...extra} />, code);
}

/** Fixed texts only: a link must not be able to put its own words on the admin page. */
function doneMessage(done: string | undefined, n: string | undefined): string | undefined {
  if (done === "saved") return "Saved.";
  const verb = done === "approve" ? "Approved" : done === "reject" ? "Rejected" : done === "delete" ? "Deleted" : undefined;
  return verb && /^\d{1,3}$/.test(n ?? "") ? `${verb} ${n} word(s).` : undefined;
}

const MIN_ADMIN_TOKEN = 24;

admin.get("/admin", async (c) => {
  if (!(await isAdmin(c, Date.now()))) return c.html(<AdminLoginPage />);
  return renderWords(c, asStatus(c.req.query("status")), { message: doneMessage(c.req.query("done"), c.req.query("n")) });
});

admin.post("/admin/login", async (c) => {
  const now = Date.now();
  const { limit, windowMs } = LIMITS.adminLogin;
  if (!(await allow(c.env.DB, `admin:${await ipKey(c)}`, limit, windowMs, now))) {
    return c.html(<AdminLoginPage error="Too many attempts. Try again later." />, 429);
  }
  const token = await formField(c.req, "token");
  // Compare hashes so the comparison is fixed-length.
  const ok = !!c.env.ADMIN_TOKEN && safeEqual(await sha256Hex(token), await sha256Hex(c.env.ADMIN_TOKEN));
  if (!ok) return c.html(<AdminLoginPage error="Wrong token." />, 401);
  await setAdminSession(c, now);
  return c.redirect("/admin", 303);
});

admin.post("/admin/logout", async (c) => {
  await clearAdminSession(c);
  return c.redirect("/admin", 303);
});

// Everything below requires the admin session.
admin.use("/admin/words/*", async (c, next) => {
  if (!(await isAdmin(c, Date.now()))) return c.text("Forbidden", 403);
  await next();
});

admin.post("/admin/words/bulk", async (c) => {
  const body = await readForm(c.req, { all: true });
  const status = asStatus(body.status);
  const action = body.action;
  const ids = ([] as unknown[])
    .concat(body.ids ?? [])
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 500);
  if (ids.length === 0) return renderWords(c, status, { error: "Select at least one word." }, 400);
  const now = Date.now();
  const db = c.env.DB;
  let stmts: D1PreparedStatement[];
  if (action === "approve" || action === "reject") {
    const to = action === "approve" ? "approved" : "rejected";
    stmts = ids.map((id) => db.prepare(Q.setWordStatus).bind(id, to, now));
  } else if (action === "delete") {
    stmts = ids.map((id) => db.prepare(Q.deleteWord).bind(id));
  } else {
    return renderWords(c, status, { error: "Unknown action." }, 400);
  }
  await db.batch(stmts);
  return c.redirect(`/admin?status=${status}&done=${action}&n=${ids.length}`, 303);
});

admin.post("/admin/words/:id{[0-9]+}", async (c) => {
  const body = await readForm(c.req);
  const status = asStatus(body.status);
  const parsed = wordSchema.safeParse(typeof body.text === "string" ? body.text : "");
  if (!parsed.success) return renderWords(c, status, { error: firstError(parsed.error) }, 400);
  try {
    await c.env.DB.prepare(Q.editWord).bind(Number(c.req.param("id")), parsed.data, normKey(parsed.data)).run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) return renderWords(c, status, { error: `"${parsed.data}" already exists.` }, 409);
    throw e;
  }
  return c.redirect(`/admin?status=${status}&done=saved`, 303);
});
