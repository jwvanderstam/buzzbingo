// Projector screen for the host: polls the host API and shows join info, leaderboard and feed.

import type { HostScreenState, HostStateResponse } from "../contract";
import type { FeedEntry } from "../domain/feed";
import type { Standing } from "../domain/rank";
import { $, el, pageState, prependCapped } from "./lib/dom";
import { createPoller } from "./lib/poller";
import { MINUTE, timeLeft, timeOfDay } from "./lib/time";

const BOARD_MAX = 10;
const FEED_MAX = 12;
const CONCEALED = "••••";

const { gid } = pageState<HostScreenState>($("screen"));
const api = `/g/${gid}/api/host`;

let version = "";
let after = 0;
let active = true;
let endsAt = 0;
let lastChange = Date.now();
let failures = 0;

// ---------- rendering ----------

function standingItem(p: Standing) {
  const score = p.bingoAt ? `★ BINGO ${timeOfDay(p.bingoAt)}` : String(p.markCount);
  return el("li", p.bingoAt ? "has-bingo" : "", el("span", "name", p.nickname), el("span", "score", score));
}

function feedItem(e: FeedEntry) {
  const who = el("strong", "", e.nickname);
  if (e.type === "bingo") return el("li", "feed-bingo", who, " got BINGO!");
  return el("li", "", el("em", "", e.word ?? ""), " · ", who);
}

function renderBoard({ leaderboard, feed }: HostStateResponse) {
  $("screen-count").textContent = `${leaderboard.length} ${leaderboard.length === 1 ? "player" : "players"}`;
  $("screen-board").replaceChildren(...leaderboard.slice(0, BOARD_MAX).map(standingItem));
  // Un-taps are noise on a big screen; the leaderboard already reflects them.
  prependCapped($("screen-feed"), feed.filter((e) => e.type !== "unmark").map(feedItem), FEED_MAX);
}

function renderCode({ code, locked }: HostStateResponse) {
  const box = $("screen-code");
  box.dataset.code = code;
  if (!box.classList.contains("concealed")) box.textContent = code;
  $("screen-locked").hidden = !locked;
}

function renderStatus() {
  $("screen-status").textContent = active ? "Live" : "Game over";
  $("screen-over").hidden = active;
  $("screen-timer").textContent = active && endsAt ? timeLeft(endsAt) : "";
}

/** A gameday that runs out its 24 h doesn't bump the version, so the screen ends it locally. */
function tick() {
  if (active && endsAt && Date.now() >= endsAt) {
    active = false;
    poller.stop();
  }
  renderStatus();
}

// ---------- polling ----------

/** Every 10 s while things happen; slower when the room goes quiet or requests fail. 304s cost one row read. */
function interval(): number | null {
  if (!active) return null;
  const idle = Date.now() - lastChange;
  const base = idle < 10 * MINUTE ? 10_000 : idle < 60 * MINUTE ? MINUTE : 5 * MINUTE;
  return Math.min(5 * MINUTE, base * 2 ** failures);
}

async function refresh() {
  try {
    const res = await fetch(`${api}?v=${version}&after=${after}`, { cache: "no-store" });
    if (res.status === 200) apply((await res.json()) as HostStateResponse);
    else if (res.status === 403 || res.status === 404) location.reload();
    failures = res.ok || res.status === 304 ? 0 : failures + 1;
  } catch {
    failures++;
  }
  $("screen-net").textContent = failures ? "Connection problem, retrying…" : "";
}

function apply(state: HostStateResponse) {
  if (version !== "" && state.version !== version) lastChange = Date.now();
  ({ version, active, endsAt } = state);
  after = Math.max(after, ...state.feed.map((e) => e.id));
  renderCode(state);
  renderBoard(state);
  tick();
}

const poller = createPoller(refresh, interval);

// ---------- hiding the code, for screens shared with people who shouldn't join ----------

const toggle = $("toggle-code");
toggle.addEventListener("click", () => {
  const code = $("screen-code");
  const hide = code.classList.toggle("concealed");
  code.textContent = hide ? CONCEALED : code.dataset.code!;
  toggle.textContent = hide ? "Show code" : "Hide code";
  toggle.setAttribute("aria-pressed", String(hide));
});

setInterval(tick, 30_000);
void poller.poll();
