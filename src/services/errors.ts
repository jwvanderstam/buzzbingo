export type GameErrorCode =
  "too_few_words" | "ended" | "removed" | "nickname_taken" | "conflict" | "full" | "tap_limit";

/** The game refused an action. The message is meant for the player. */
export class GameError extends Error {
  constructor(
    public readonly code: GameErrorCode,
    message: string,
  ) {
    super(message);
  }
}
