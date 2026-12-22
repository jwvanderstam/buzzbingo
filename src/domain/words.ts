export const WORD_STATUSES = ["pending", "approved", "rejected"] as const;
export type WordStatus = (typeof WORD_STATUSES)[number];
