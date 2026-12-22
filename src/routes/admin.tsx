import { Hono } from "hono";
import { WORD_STATUSES, type WordStatus } from "../domain/words";
import { isAdmin, signInAdmin, signOutAdmin } from "../http/auth";
import { clientKey } from "../http/client-key";
import type { AppEnv, Ctx } from "../http/context";
import { firstError, formField, readForm, wordSchema } from "../http/validate";
import { safeEqual, sha256Hex } from "../lib/tokens";
import { MIN_ADMIN_TOKEN, RATE_LIMITS } from "../limits";
import { allow } from "../services/ratelimit";
import { applyToWords, editWord, listWords, type WordAction } from "../services/words";
import { AdminLoginPage, AdminWordsPage } from "../views/admin";

/** Managing the shared word pool. */
export const admin = new Hono<AppEnv>();

const MAX_BULK = 500;
const DONE_VERB: Record<WordAction, string> = { approve: "Approved", reject: "Rejected", delete: "Deleted" };

const isWordAction = (s: unknown): s is WordAction => typeof s === "string" && Object.hasOwn(DONE_VERB, s);
const asStatus = (s: unknown): WordStatus => WORD_STATUSES.find((status) => status === s) ?? "pending";

async function wordsPage(
  c: Ctx,
  status: WordStatus,
  note: { message?: string; error?: string } = {},
  code: 200 | 400 | 409 = 200,
) {
  const { words, counts } = await listWords(c.env.DB, status);
  const weakToken = c.env.ADMIN_TOKEN.length < MIN_ADMIN_TOKEN;
  return c.html(<AdminWordsPage status={status} words={words} counts={counts} weakToken={weakToken} {...note} />, code);
}

/** Fixed texts only: a link must not be able to put its own words on the admin page. */
function doneMessage(done: string | undefined, n: string | undefined): string | undefined {
  if (done === "saved") return "Saved.";
  return isWordAction(done) && /^\d{1,3}$/.test(n ?? "") ? `${DONE_VERB[done]} ${n} word(s).` : undefined;
}

admin.get("/admin", async (c) => {
  if (!(await isAdmin(c, Date.now()))) return c.html(<AdminLoginPage />);
  return wordsPage(c, asStatus(c.req.query("status")), { message: doneMessage(c.req.query("done"), c.req.query("n")) });
});

admin.post("/admin/login", async (c) => {
  const now = Date.now();
  if (!(await allow(c.env.DB, `admin:${await clientKey(c)}`, RATE_LIMITS.adminLogin, now))) {
    return c.html(<AdminLoginPage error="Too many attempts. Try again later." />, 429);
  }
  const token = await formField(c.req, "token");
  // Compare hashes so the comparison is fixed-length.
  const ok = !!c.env.ADMIN_TOKEN && safeEqual(await sha256Hex(token), await sha256Hex(c.env.ADMIN_TOKEN));
  if (!ok) return c.html(<AdminLoginPage error="Wrong token." />, 401);
  await signInAdmin(c, now);
  return c.redirect("/admin", 303);
});

admin.post("/admin/logout", async (c) => {
  await signOutAdmin(c);
  return c.redirect("/admin", 303);
});

// Everything below requires the admin session.
admin.use("/admin/words/*", async (c, next) => {
  if (!(await isAdmin(c, Date.now()))) return c.text("Forbidden", 403);
  await next();
});

/** The ticked checkboxes: one string, a list of strings, or nothing. */
const selectedIds = (field: unknown): number[] =>
  [field ?? []]
    .flat()
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, MAX_BULK);

admin.post("/admin/words/bulk", async (c) => {
  const { status: statusField, action, ids: idsField } = await readForm(c.req, { all: true });
  const status = asStatus(statusField);
  const ids = selectedIds(idsField);
  if (ids.length === 0) return wordsPage(c, status, { error: "Select at least one word." }, 400);
  if (!isWordAction(action)) return wordsPage(c, status, { error: "Unknown action." }, 400);
  await applyToWords(c.env.DB, ids, action, Date.now());
  return c.redirect(`/admin?status=${status}&done=${action}&n=${ids.length}`, 303);
});

admin.post("/admin/words/:id{[0-9]+}", async (c) => {
  const { status: statusField, text } = await readForm(c.req);
  const status = asStatus(statusField);
  const parsed = wordSchema.safeParse(typeof text === "string" ? text : "");
  if (!parsed.success) return wordsPage(c, status, { error: firstError(parsed.error) }, 400);
  if (!(await editWord(c.env.DB, Number(c.req.param("id")), parsed.data))) {
    return wordsPage(c, status, { error: `"${parsed.data}" already exists.` }, 409);
  }
  return c.redirect(`/admin?status=${status}&done=saved`, 303);
});
