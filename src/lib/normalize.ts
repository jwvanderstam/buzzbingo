/** Trim and collapse internal whitespace; this is the display form. */
export function collapse(s: string): string {
  return s.normalize("NFC").trim().replace(/\s+/g, " ");
}

/**
 * Dedupe key for words and nicknames: ignores case, invisible characters and compatibility forms
 * (full-width letters and the like), so "Ann" can't be impersonated by a look-alike "Ann<ZWSP>".
 */
export function normKey(s: string): string {
  return collapse(s.normalize("NFKC").replace(/\p{Default_Ignorable_Code_Point}/gu, "")).toLowerCase();
}

export const WORD_MAX = 40;
export const NICK_MAX = 20;
