import { Hono } from "hono";
import type { GamedayRow, PlayerRow } from "../db/rows";
import { isActive } from "../domain/clock";
import { COOKIE, clearGamedayCookie, currentPlayer, hasJoinOk, isHost } from "../http/auth";
import type { AppEnv, Ctx } from "../http/context";
import { isCodeLocked } from "../services/joining";
import { gamedayResults } from "../services/results";
import { CodePage, NicknamePage } from "../views/join";
import { Message } from "../views/layout";
import { PlayPage, RemovedPage } from "../views/play";
import { ResultsPage } from "../views/results";
import { ended, GAMEDAY_PATH, gamedayId, loadGameday, locked, notFound } from "./gameday";

/** A gameday's own address (the card, or the next step towards one), leaving, and the results. */
export const play = new Hono<AppEnv>();

play.get(GAMEDAY_PATH, async (c) => {
  const g = await loadGameday(c);
  if (!g) return notFound(c);
  const now = Date.now();
  const player = await currentPlayer(c, g.id);
  if (player) return player.removed_at === null ? playPage(c, g, player, now) : c.html(<RemovedPage gid={g.id} />, 403);
  if (!isActive(g, now)) return ended(c);
  if ((await isHost(c, g)) || (await hasJoinOk(c, g, now))) return c.html(<NicknamePage gid={g.id} />);
  if (isCodeLocked(g)) return locked(c);
  return c.html(<CodePage gid={g.id} />);
});

const playPage = (c: Ctx, g: GamedayRow, player: PlayerRow, now: number) =>
  c.html(
    <PlayPage
      active={isActive(g, now)}
      card={JSON.parse(player.card_json) as string[]}
      state={{
        gid: g.id,
        playerId: player.id,
        marks: player.marks,
        endsAt: g.ends_at,
        endedAt: g.ended_at,
        bingoAt: player.first_bingo_at,
        bingoLine: player.first_bingo_line,
      }}
    />,
  );

play.post(`${GAMEDAY_PATH}/leave`, (c) => {
  const gid = gamedayId(c);
  clearGamedayCookie(c, COOKIE.player, gid);
  return c.redirect(`/g/${gid}`, 303);
});

/** After the game ends; host and current players only. */
play.get(`${GAMEDAY_PATH}/results`, async (c) => {
  const g = await loadGameday(c);
  if (!g) return notFound(c);
  const host = await isHost(c, g);
  const player = host ? null : await currentPlayer(c, g.id);
  if (!host && (!player || player.removed_at !== null)) {
    return c.html(
      <Message title="Players only" text="Results are visible to the host and the players of this gameday." />,
      403,
    );
  }
  const now = Date.now();
  if (isActive(g, now)) {
    const back = { href: host ? `/g/${g.id}/host` : `/g/${g.id}`, label: "Back to the game" };
    return c.html(<Message title="Still playing" text="Results appear when the game ends." link={back} />, 409);
  }
  return c.html(
    <ResultsPage gid={g.id} results={await gamedayResults(c.env.DB, g, now)} startedAt={g.created_at} isHost={host} />,
  );
});
