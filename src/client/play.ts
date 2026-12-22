// The player's card: tapping, the live leaderboard and feed, and suggesting words.

import type { ErrorResponse, MarkResponse, PlayState, StateResponse, SuggestResponse } from "../contract";
import { completedLines, isMarked, LINES, setCell } from "../domain/bingo";
import type { FeedEntry } from "../domain/feed";
import type { Standing } from "../domain/rank";
import { $, el, pageState, prependCapped } from "./lib/dom";
import { celebrate, toast, vibrate } from "./lib/feedback";
import { fitCells } from "./lib/fit-cells";
import { postJson } from "./lib/http";
import { createPoller } from "./lib/poller";
import { setUpTabs } from "./lib/tabs";
import { MINUTE, timeLeft, timeOfDay } from "./lib/time";

const FEED_MAX = 100;

const init = pageState<PlayState>($("app"));
const api = `/g/${init.gid}/api`;
const cells = [...document.querySelectorAll<HTMLButtonElement>(".card .cell")];
const wordCells = cells.filter((c) => c.dataset.cell !== undefined);

let { marks, endsAt, bingoAt } = init;
let active = init.endedAt === null && Date.now() < endsAt;
let version = -1;
let after = 0;
let lastChange = Date.now();
let tapsInFlight = 0;

// ---------- rendering ----------

function render() {
  // A gameday that runs out its 24 h doesn't bump the version, so the page ends it locally.
  if (Date.now() >= endsAt) active = false;
  const winning = new Set(completedLines(marks).flatMap((line) => LINES[line]!));
  for (const [i, cell] of cells.entries()) cell.classList.toggle("win", winning.has(i));
  for (const cell of wordCells) {
    cell.setAttribute("aria-pressed", String(isMarked(marks, Number(cell.dataset.cell))));
    cell.disabled = !active;
  }
  const pill = $("bingo-pill");
  pill.textContent = bingoAt ? `★ BINGO ${timeOfDay(bingoAt)}` : "No bingo yet";
  pill.classList.toggle("pill-win", !!bingoAt);
  $("results-link").hidden = active;
  $("timer").textContent = active ? timeLeft(endsAt) : "Game over";
}

function standingItem(p: Standing) {
  const score = p.bingoAt ? `★ ${timeOfDay(p.bingoAt)} · ${p.markCount}` : `${p.markCount} marked`;
  return el("li", p.id === init.playerId ? "me" : "", el("span", "", p.nickname), el("span", "score", score));
}

function feedItem(e: FeedEntry) {
  const who = el("strong", "", e.nickname);
  const time = el("time", "", timeOfDay(e.at));
  if (e.type === "bingo") return el("li", "feed-bingo", who, " got BINGO! ", time);
  return el("li", "", who, e.type === "mark" ? " tapped " : " un-tapped ", el("em", "", e.word ?? ""), " at ", time);
}

// ---------- tapping ----------

async function tap(cell: number) {
  if (!active) return;
  const marked = !isMarked(marks, cell);
  marks = setCell(marks, cell, marked); // optimistic; undone when the server refuses
  render();
  vibrate(15);
  tapsInFlight++;
  try {
    const res = await postJson(`${api}/mark`, { cell, marked });
    if (res.ok) {
      tapAccepted((await res.json()) as MarkResponse);
    } else {
      marks = setCell(marks, cell, !marked);
      tapRefused(res.status, (await res.json().catch(() => ({}))) as Partial<ErrorResponse>);
    }
  } catch {
    marks = setCell(marks, cell, !marked);
    toast("Network problem. Tap again.");
  } finally {
    tapsInFlight--;
    render();
  }
}

function tapAccepted(body: MarkResponse) {
  if (tapsInFlight === 1) marks = body.marks;
  bingoAt = body.bingoAt;
  if (body.newBingo) {
    celebrate();
    void poller.poll(); // let the leaderboard catch up right away
  }
  lastChange = Date.now();
}

function tapRefused(status: number, body: Partial<ErrorResponse>) {
  if (status === 409 && body.code === "ended") active = false;
  if (status === 401 || status === 403) location.reload();
  toast(body.error ?? "That didn't work. Try again.");
}

// ---------- polling (backs off when nothing happens) ----------

function interval(): number | null {
  if (!active) return null;
  const idle = Date.now() - lastChange;
  if (idle < 10 * MINUTE) return 30_000;
  if (idle < 60 * MINUTE) return 2 * MINUTE;
  return 5 * MINUTE;
}

async function refresh() {
  try {
    const res = await fetch(`${api}/state?v=${version}&after=${after}`, { cache: "no-store" });
    if (res.status === 200) apply((await res.json()) as StateResponse);
    else if (res.status === 401) location.reload();
  } catch {
    /* offline: try again next time */
  }
}

function apply(state: StateResponse) {
  if (state.me.removed) {
    location.reload();
    return;
  }
  if (version !== -1 && state.version !== version) lastChange = Date.now();
  ({ version, endsAt, active } = state);
  if (tapsInFlight === 0) marks = state.me.marks;
  bingoAt = state.me.bingoAt;
  $("leaderboard").replaceChildren(...state.leaderboard.map(standingItem));
  prependCapped($("feed"), state.feed.map(feedItem), FEED_MAX);
  after = Math.max(after, ...state.feed.map((e) => e.id));
  render();
}

const poller = createPoller(refresh, interval);

// ---------- suggesting a word ----------

async function suggest() {
  const input = $<HTMLInputElement>("suggest-text");
  const note = $("suggest-msg");
  try {
    const res = await postJson(`${api}/words`, { text: input.value });
    const body = (await res.json()) as Partial<SuggestResponse & ErrorResponse>;
    note.textContent = body.message ?? body.error ?? "";
    if (res.ok) input.value = "";
  } catch {
    note.textContent = "Network problem. Try again.";
  }
}

// ---------- start ----------

for (const cell of wordCells) cell.addEventListener("click", () => void tap(Number(cell.dataset.cell)));
$("suggest-form").addEventListener("submit", (e) => {
  e.preventDefault();
  void suggest();
});
setUpTabs((panelId) => {
  if (panelId === "panel-card") fitCells(cells);
});

let resizeTimer: number | undefined;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => fitCells(cells), 100);
});

render();
fitCells(cells);
setInterval(render, 30_000);
void poller.poll();
