import { z } from "zod";
import { isValidCell } from "../domain/bingo";
import { WORDS_PER_CARD } from "../domain/card";
import { collapse, normKey } from "../domain/normalize";
import { CUSTOM_WORDS_INPUT_MAX, CUSTOM_WORDS_MAX, NICK_MAX, WORD_MAX } from "../limits";

/** No control characters or bidi overrides (they reorder the text around them), and something visible. */
const cleanText = (s: string) => !/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(s) && normKey(s) !== "";

/** One line of visible text, whitespace collapsed. */
const textSchema = (max: number, whenEmpty: string) =>
  z
    .string()
    .transform(collapse)
    .pipe(
      z.string().min(1, whenEmpty).max(max, `Use at most ${max} characters.`).refine(cleanText, "Invalid characters."),
    );

export const nicknameSchema = textSchema(NICK_MAX, "Enter a nickname.");
export const wordSchema = textSchema(WORD_MAX, "Enter a word.");

/**
 * A host's own word list: one word or phrase per line. Blank lines are ignored and
 * case-insensitive duplicates dropped (first spelling wins). Blank input means "use the
 * shared pool" and yields `words: null`.
 */
export function parseCustomWords(input: string): { ok: true; words: string[] | null } | { ok: false; error: string } {
  if (input.length > CUSTOM_WORDS_INPUT_MAX)
    return { ok: false, error: `That list is too long. Use at most ${CUSTOM_WORDS_MAX} short words.` };
  const lines = input.split(/\r?\n/).filter((l) => collapse(l) !== "");
  if (lines.length === 0) return { ok: true, words: null };
  const seen = new Set<string>();
  const words: string[] = [];
  for (const line of lines) {
    const r = wordSchema.safeParse(line);
    if (!r.success) {
      const shown = collapse(line).slice(0, WORD_MAX);
      return { ok: false, error: `"${shown}": ${firstError(r.error)}` };
    }
    const key = normKey(r.data);
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(r.data);
  }
  if (words.length > CUSTOM_WORDS_MAX)
    return { ok: false, error: `Use at most ${CUSTOM_WORDS_MAX} words (you entered ${words.length}).` };
  if (words.length < WORDS_PER_CARD) {
    return {
      ok: false,
      error: `A card needs ${WORDS_PER_CARD} different words. You entered ${words.length}; add ${WORDS_PER_CARD - words.length} more, or clear the list to use the shared words.`,
    };
  }
  return { ok: true, words };
}

export const codeSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "The code is 4 digits.");

export const markSchema = z.object({ cell: z.number().refine(isValidCell), marked: z.boolean() });

export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input.";

// ---- Reading the request body ----

type FormReq = { parseBody(options?: { all?: boolean }): Promise<Record<string, unknown>> };

/** The form body, or an empty one when it is malformed (a client error, not a crash). */
export const readForm = (req: FormReq, options?: { all?: boolean }) =>
  req.parseBody(options).catch((): Record<string, unknown> => ({}));

/** Read a single string field from a urlencoded/multipart form body. */
export async function formField(req: FormReq, name: string): Promise<string> {
  const body = await readForm(req);
  const v = body[name];
  return typeof v === "string" ? v : "";
}

/** The JSON body, or null when it is malformed. */
export const readJson = (req: { json(): Promise<unknown> }): Promise<unknown> => req.json().catch(() => null);

/** Read a single string field from a JSON body. */
export async function jsonField(req: { json(): Promise<unknown> }, name: string): Promise<string> {
  const body = (await readJson(req)) as Record<string, unknown> | null;
  const v = body?.[name];
  return typeof v === "string" ? v : "";
}
