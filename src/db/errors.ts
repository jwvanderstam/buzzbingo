/** D1 reports a violated UNIQUE constraint only in the message text. */
export const isUniqueViolation = (e: unknown) => String(e).includes("UNIQUE");
