import type { GamedayRow } from "../db/rows";
import { isHost } from "../http/auth";
import type { Ctx } from "../http/context";
import { getGameday } from "../services/gamedays";
import { Message } from "../views/layout";

/** What every route under /g/:gid shares: the path, finding the gameday, and the standard refusals. */
export const GAMEDAY_PATH = "/g/:gid{[A-Za-z0-9_-]{16}}";

export const gamedayId = (c: Ctx) => c.req.param("gid")!;
export const loadGameday = (c: Ctx) => getGameday(c.env.DB, gamedayId(c));
export const gamedayUrl = (c: Ctx, gid: string) => `${new URL(c.req.url).origin}/g/${gid}`;

export const notFound = (c: Ctx) =>
  c.html(
    <Message
      title="Not found"
      text="This gameday doesn't exist (or was cleaned up after 30 days)."
      link={{ href: "/", label: "Start a new one" }}
    />,
    404,
  );
export const ended = (c: Ctx) =>
  c.html(<Message title="Game over" text="This gameday has ended, so no one can join anymore." />, 410);
export const locked = (c: Ctx) =>
  c.html(
    <Message title="Locked" text="Joining is locked after too many wrong codes. Ask the host for a new code." />,
    423,
  );

/** The gameday if the caller is its host, otherwise the refusal to send back. */
export async function requireHost(c: Ctx): Promise<GamedayRow | Response> {
  const g = await loadGameday(c);
  if (!g) return notFound(c);
  if (!(await isHost(c, g)))
    return c.html(<Message title="Host only" text="Only the host of this gameday can open this page." />, 403);
  return g;
}
