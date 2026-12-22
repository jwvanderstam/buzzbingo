import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import qrcode from "qrcode-generator";
import {
  type Ctx, clearGamedayCookie, COOKIE, currentPlayer, hasJoinOk, ipKey, isHost, isHostToken, playerByToken,
  setGamedayCookie, setJoinOk,
} from "../auth";
import { CODE_LOCK_TOTAL, getGameday, type GamedayRow, Q } from "../db";
import type { Env } from "../env";
import { checkJoinCode, createGameday, endGameday, gamedayResults, GameError, joinGameday, regenerateCode, removePlayer } from "../game";
import { isActive } from "../lib/clock";
import { allow, LIMITS } from "../lib/ratelimit";
import { ID_RE } from "../lib/tokens";
import { Message } from "../views/layout";
import {
  CodePage, HostPage, HostScreenPage, LandingPage, NicknamePage, PlayPage, RemovedPage, ResultsPage, ResumePage, WelcomePage,
} from "../views/pages";
import { codeSchema, firstError, formField, nicknameSchema, parseCustomWords } from "./validate";

export const pub = new Hono<{ Bindings: Env }>();

const G = "/g/:gid{[A-Za-z0-9_-]{16}}";
const origin = (c: Ctx) => new URL(c.req.url).origin;
const notFound = (c: Ctx) =>
  c.html(<Message title="Not found" text="This gameday doesn't exist (or was cleaned up after 30 days)." link={{ href: "/", label: "Start a new one" }} />, 404);
const ended = (c: Ctx) => c.html(<Message title="Game over" text="This gameday has ended, so no one can join anymore." />, 410);
const locked = (c: Ctx) =>
  c.html(<Message title="Locked" text="Joining is locked after too many wrong codes. Ask the host for a new code." />, 423);

async function load(c: Ctx): Promise<GamedayRow | null> {
  return getGameday(c.env.DB, c.req.param("gid")!);
}

pub.get("/", (c) => c.html(<LandingPage />));

pub.post("/gamedays", async (c) => {
  const now = Date.now();
  // Validate before rate limiting, so fixing a typo in the list doesn't use up the hourly quota.
  const wordsInput = await formField(c.req, "words");
  const custom = parseCustomWords(wordsInput);
  if (!custom.ok) return c.html(<LandingPage error={custom.error} words={wordsInput} />, 400);
  const { limit, windowMs } = LIMITS.create;
  if (!(await allow(c.env.DB, `create:${await ipKey(c)}`, limit, windowMs, now))) {
    return c.html(<LandingPage error="You started a lot of gamedays recently. Please try again in an hour." words={wordsInput} />, 429);
  }
  try {
    const { id, hostToken } = await createGameday(c.env.DB, now, custom.words);
    setGamedayCookie(c, COOKIE.host, hostToken, id);
    return c.redirect(`/g/${id}/host`, 303);
  } catch (e) {
    if (e instanceof GameError) return c.html(<LandingPage error={e.message} words={wordsInput} />, 503);
    throw e;
  }
});

pub.get(G, async (c) => {
  const g = await load(c);
  if (!g) return notFound(c);
  const now = Date.now();
  const player = await currentPlayer(c, g.id);
  if (player) {
    if (player.removed_at !== null) return c.html(<RemovedPage gid={g.id} />, 403);
    const active = isActive(g, now);
    return c.html(
      <PlayPage
        active={active}
        card={JSON.parse(player.card_json)}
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
  }
  if (!isActive(g, now)) return ended(c);
  if ((await isHost(c, g)) || (await hasJoinOk(c, g, now))) return c.html(<NicknamePage gid={g.id} />);
  if (g.failed_code_attempts >= CODE_LOCK_TOTAL) return locked(c);
  return c.html(<CodePage gid={g.id} />);
});

pub.post(`${G}/code`, async (c) => {
  const g = await load(c);
  if (!g) return notFound(c);
  const now = Date.now();
  if (!isActive(g, now)) return ended(c);
  if (g.failed_code_attempts >= CODE_LOCK_TOTAL) return locked(c);

  const key = `code:${g.id}:${await ipKey(c)}`;
  const { limit, windowMs } = LIMITS.wrongCode;
  const parsed = codeSchema.safeParse(await formField(c.req, "code"));
  if (!parsed.success) return c.html(<CodePage gid={g.id} error={firstError(parsed.error)} />, 400);
  switch (await checkJoinCode(c.env.DB, g.id, parsed.data, key, limit, windowMs, now)) {
    case "locked":
      return locked(c);
    case "limited":
      return c.html(<CodePage gid={g.id} error="Too many wrong codes. Wait 10 minutes and try again." />, 429);
    case "wrong":
      return c.html(<CodePage gid={g.id} error="That code is not right." />, 400);
    case "ok":
      await setJoinOk(c, g.id, parsed.data, now);
      return c.redirect(`/g/${g.id}`, 303);
  }
});

pub.post(`${G}/join`, async (c) => {
  const g = await load(c);
  if (!g) return notFound(c);
  const now = Date.now();
  if (!isActive(g, now)) return ended(c);
  const existing = await currentPlayer(c, g.id);
  if (existing && existing.removed_at === null) return c.redirect(`/g/${g.id}`, 303);
  if (!(await isHost(c, g)) && !(await hasJoinOk(c, g, now))) return c.redirect(`/g/${g.id}`, 303);

  const raw = await formField(c.req, "nickname");
  const parsed = nicknameSchema.safeParse(raw);
  if (!parsed.success) return c.html(<NicknamePage gid={g.id} value={raw} error={firstError(parsed.error)} />, 400);
  try {
    const { token } = await joinGameday(c.env.DB, g, parsed.data, now);
    setGamedayCookie(c, COOKIE.player, token, g.id);
    clearGamedayCookie(c, COOKIE.join, g.id);
    return c.redirect(`/g/${g.id}/welcome`, 303);
  } catch (e) {
    if (e instanceof GameError && (e.code === "nickname_taken" || e.code === "full")) {
      return c.html(<NicknamePage gid={g.id} value={raw} error={e.message} />, 409);
    }
    if (e instanceof GameError && e.code === "ended") return ended(c);
    throw e;
  }
});

pub.get(`${G}/welcome`, async (c) => {
  const gid = c.req.param("gid")!;
  const player = await currentPlayer(c, gid);
  if (!player) return c.redirect(`/g/${gid}`, 303);
  const token = getCookie(c, COOKIE.player)!;
  return c.html(<WelcomePage gid={gid} nickname={player.nickname} resumeUrl={`${origin(c)}/g/${gid}/resume#p.${token}`} />);
});

pub.get(`${G}/resume`, (c) => c.html(<ResumePage gid={c.req.param("gid")!} />));

pub.post(`${G}/resume`, async (c) => {
  const g = await load(c);
  if (!g) return c.json({ error: "Gameday not found." }, 404);
  const body = (await c.req.json().catch(() => null)) as { token?: unknown } | null;
  const value = typeof body?.token === "string" ? body.token : "";
  const [kind, token] = [value.slice(0, 2), value.slice(2)];
  if (kind === "p." && (await playerByToken(c.env.DB, token, g.id))) {
    setGamedayCookie(c, COOKIE.player, token, g.id);
    return c.json({ redirect: `/g/${g.id}` });
  }
  if (kind === "h." && (await isHostToken(g, token))) {
    setGamedayCookie(c, COOKIE.host, token, g.id);
    return c.json({ redirect: `/g/${g.id}/host` });
  }
  return c.json({ error: "This link is not valid." }, 400);
});

pub.post(`${G}/leave`, (c) => {
  const gid = c.req.param("gid")!;
  clearGamedayCookie(c, COOKIE.player, gid);
  return c.redirect(`/g/${gid}`, 303);
});

// ---- Host ----

async function requireHost(c: Ctx): Promise<GamedayRow | Response> {
  const g = await load(c);
  if (!g) return notFound(c);
  if (!(await isHost(c, g))) return c.html(<Message title="Host only" text="Only the host of this gameday can open this page." />, 403);
  return g;
}

function qrSvg(url: string) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

pub.get(`${G}/host`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  const shareUrl = `${origin(c)}/g/${g.id}`;
  const { results } = await c.env.DB.prepare(Q.playersOfGameday)
    .bind(g.id)
    .all<{ id: string; nickname: string; removed_at: number | null }>();
  return c.html(
    <HostPage
      gid={g.id}
      code={g.join_code}
      shareUrl={shareUrl}
      qrSvg={qrSvg(shareUrl)}
      hostResumeUrl={`${shareUrl}/resume#h.${getCookie(c, COOKIE.host)}`}
      active={isActive(g, Date.now())}
      endsAt={g.ends_at}
      locked={g.failed_code_attempts >= CODE_LOCK_TOTAL}
      players={results.map((p) => ({ id: p.id, nickname: p.nickname, removed: p.removed_at !== null }))}
    />,
  );
});

pub.get(`${G}/host/screen`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  const joinUrl = `${origin(c)}/g/${g.id}`;
  return c.html(<HostScreenPage state={{ gid: g.id, joinUrl }} code={g.join_code} qrSvg={qrSvg(joinUrl)} active={isActive(g, Date.now())} />);
});

// ---- Results (after the game ends; host and players only) ----

pub.get(`${G}/results`, async (c) => {
  const g = await load(c);
  if (!g) return notFound(c);
  const host = await isHost(c, g);
  const player = host ? null : await currentPlayer(c, g.id);
  if (!host && (!player || player.removed_at !== null)) {
    return c.html(<Message title="Players only" text="Results are visible to the host and the players of this gameday." />, 403);
  }
  const now = Date.now();
  if (isActive(g, now)) {
    return c.html(
      <Message title="Still playing" text="Results appear when the game ends." link={{ href: host ? `/g/${g.id}/host` : `/g/${g.id}`, label: "Back to the game" }} />,
      409,
    );
  }
  return c.html(<ResultsPage gid={g.id} results={await gamedayResults(c.env.DB, g, now)} startedAt={g.created_at} isHost={host} />);
});

pub.post(`${G}/host/end`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  await endGameday(c.env.DB, g.id, Date.now());
  return c.redirect(`/g/${g.id}/host`, 303);
});

pub.post(`${G}/host/code`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  await regenerateCode(c.env.DB, g.id, Date.now());
  return c.redirect(`/g/${g.id}/host`, 303);
});

pub.post(`${G}/host/players/:pid/remove`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  const pid = c.req.param("pid");
  if (ID_RE.test(pid)) await removePlayer(c.env.DB, g.id, pid, Date.now());
  return c.redirect(`/g/${g.id}/host`, 303);
});
