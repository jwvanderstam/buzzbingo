import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import qrcode from "qrcode-generator";
import { isActive } from "../domain/clock";
import { COOKIE } from "../http/auth";
import type { AppEnv } from "../http/context";
import { ID_RE } from "../lib/tokens";
import { endGameday, regenerateCode } from "../services/gamedays";
import { isCodeLocked } from "../services/joining";
import { listPlayers, removePlayer } from "../services/players";
import { HostPage } from "../views/host";
import { HostScreenPage } from "../views/host-screen";
import { GAMEDAY_PATH, gamedayUrl, requireHost } from "./gameday";

/** The host's pages and controls. Every route starts with requireHost. */
export const host = new Hono<AppEnv>();

function qrSvg(url: string): string {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

host.get(`${GAMEDAY_PATH}/host`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  const shareUrl = gamedayUrl(c, g.id);
  return c.html(
    <HostPage
      gid={g.id}
      code={g.join_code}
      shareUrl={shareUrl}
      qrSvg={qrSvg(shareUrl)}
      hostResumeUrl={`${shareUrl}/resume#h.${getCookie(c, COOKIE.host)}`}
      active={isActive(g, Date.now())}
      locked={isCodeLocked(g)}
      players={await listPlayers(c.env.DB, g.id)}
    />,
  );
});

host.get(`${GAMEDAY_PATH}/host/screen`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  const joinUrl = gamedayUrl(c, g.id);
  return c.html(
    <HostScreenPage
      state={{ gid: g.id, joinUrl }}
      code={g.join_code}
      qrSvg={qrSvg(joinUrl)}
      active={isActive(g, Date.now())}
    />,
  );
});

host.post(`${GAMEDAY_PATH}/host/end`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  await endGameday(c.env.DB, g.id, Date.now());
  return c.redirect(`/g/${g.id}/host`, 303);
});

host.post(`${GAMEDAY_PATH}/host/code`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  await regenerateCode(c.env.DB, g.id, Date.now());
  return c.redirect(`/g/${g.id}/host`, 303);
});

host.post(`${GAMEDAY_PATH}/host/players/:pid/remove`, async (c) => {
  const g = await requireHost(c);
  if (g instanceof Response) return g;
  const pid = c.req.param("pid");
  if (ID_RE.test(pid)) await removePlayer(c.env.DB, g.id, pid, Date.now());
  return c.redirect(`/g/${g.id}/host`, 303);
});
