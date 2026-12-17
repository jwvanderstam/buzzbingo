/** Trim and collapse internal whitespace; this is the display form. */
export function collapse(s: string): string {
  return s.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** Case-insensitive dedupe key for words and nicknames. */
export function normKey(s: string): string {
  return collapse(s).toLowerCase();
}

export const WORD_MAX = 40;
export const NICK_MAX = 20;
