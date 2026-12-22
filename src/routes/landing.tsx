import { Hono } from "hono";
import { COOKIE, setGamedayCookie } from "../http/auth";
import { clientKey } from "../http/client-key";
import type { AppEnv } from "../http/context";
import { formField, parseCustomWords } from "../http/validate";
import { RATE_LIMITS } from "../limits";
import { GameError } from "../services/errors";
import { createGameday } from "../services/gamedays";
import { allow } from "../services/ratelimit";
import { LandingPage } from "../views/landing";

/** The start page, and starting a gameday. */
export const landing = new Hono<AppEnv>();

landing.get("/", (c) => c.html(<LandingPage />));

landing.post("/gamedays", async (c) => {
  const now = Date.now();
  const words = await formField(c.req, "words");
  const refuse = (error: string, status: 400 | 429 | 503) =>
    c.html(<LandingPage error={error} words={words} />, status);

  // Validate before rate limiting, so fixing a typo in the list doesn't use up the hourly quota.
  const custom = parseCustomWords(words);
  if (!custom.ok) return refuse(custom.error, 400);
  if (!(await allow(c.env.DB, `create:${await clientKey(c)}`, RATE_LIMITS.create, now))) {
    return refuse("You started a lot of gamedays recently. Please try again in an hour.", 429);
  }
  try {
    const { id, hostToken } = await createGameday(c.env.DB, now, custom.words);
    setGamedayCookie(c, COOKIE.host, hostToken, id);
    return c.redirect(`/g/${id}/host`, 303);
  } catch (e) {
    if (e instanceof GameError) return refuse(e.message, 503);
    throw e;
  }
});
