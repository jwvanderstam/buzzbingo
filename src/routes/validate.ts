import { z } from "zod";
import { NICK_MAX, WORD_MAX, collapse } from "../lib/normalize";

const noControl = (s: string) => !/\p{Cc}/u.test(s);

export const nicknameSchema = z
  .string()
  .transform(collapse)
  .pipe(z.string().min(1, "Enter a nickname.").max(NICK_MAX, `Use at most ${NICK_MAX} characters.`).refine(noControl, "Invalid characters."));

export const wordSchema = z
  .string()
  .transform(collapse)
  .pipe(z.string().min(1, "Enter a word.").max(WORD_MAX, `Use at most ${WORD_MAX} characters.`).refine(noControl, "Invalid characters."));

export const codeSchema = z.string().trim().regex(/^\d{4}$/, "The code is 4 digits.");

export const markSchema = z.object({ cell: z.number().int().min(0).max(24), marked: z.boolean() });

export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input.";

/** Read a single string field from a urlencoded/multipart form body. */
export async function formField(req: { parseBody(): Promise<Record<string, unknown>> }, name: string): Promise<string> {
  const body = await req.parseBody();
  const v = body[name];
  return typeof v === "string" ? v : "";
}
