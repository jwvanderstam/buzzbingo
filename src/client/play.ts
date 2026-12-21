import { completedLines, isMarked, LINES, setCell } from "../lib/bingo";

interface InitState {
  gid: string;
  playerId: string;
  marks: number;
  endsAt: number;
  endedAt: number | null;
  bingoAt: number | null;
  bingoLine: number | null;
}
interface Standing { id: string; nickname: string; markCount: number; bingoAt: number | null }
interface FeedItem { id: number; nickname: string; type: "mark" | "unmark" | "bingo"; word: string | null; at: number }
interface StateResponse {
  version: number;
  endsAt: number;
  endedAt: number | null;
  active: boolean;
  me: { id: string; removed: boolean; marks: number; markCount: number; bingoAt: number | null };
  leaderboard: Standing[];
  feed: FeedItem[];
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const app = $("app");
const init = JSON.parse(app.dataset.state!) as InitState;
const base = `/g/${init.gid}`;

let marks = init.marks;
let endsAt = init.endsAt;
let endedAt = init.endedAt;
let bingoAt = init.bingoAt;
let active = endedAt === null && Date.now() < endsAt;
let version = -1;
let after = 0;
let lastChange = Date.now();
let inFlight = 0;
let timer: number | undefined;

const allCells = [...document.querySelectorAll<HTMLButtonElement>(".card .cell")];
const tapCells = allCells.filter((c) => c.dataset.cell !== undefined);

// ---------- rendering ----------

const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function render() {
  const win = new Set(completedLines(marks).flatMap((l) => LINES[l]!));
  allCells.forEach((el, i) => el.classList.toggle("win", win.has(i)));
  for (const el of tapCells) {
    el.setAttribute("aria-pressed", String(isMarked(marks, Number(el.dataset.cell))));
    el.disabled = !active;
  }
  const pill = $("bingo-pill");
  pill.textContent = bingoAt ? `★ BINGO ${hhmm(bingoAt)}` : "No bingo yet";
  pill.classList.toggle("pill-win", !!bingoAt);
  $("results-link").hidden = active;
  renderTimer();
}

function renderTimer() {
  const left = endsAt - Date.now();
  if (active && left <= 0) {
    active = false;
    render();
    return;
  }
  const t = $("timer");
  if (!active) {
    t.textContent = "Game over";
    return;
  }
  const mins = Math.max(1, Math.ceil(left / 60000));
  t.textContent = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
}

function renderLeaderboard(list: Standing[]) {
  const ol = $("leaderboard");
  ol.replaceChildren(
    ...list.map((p) => {
      const li = document.createElement("li");
      if (p.id === init.playerId) li.classList.add("me");
      const name = document.createElement("span");
      name.textContent = p.nickname;
      const score = document.createElement("span");
      score.className = "score";
      score.textContent = p.bingoAt ? `★ ${hhmm(p.bingoAt)} · ${p.markCount}` : `${p.markCount} marked`;
      li.append(name, score);
      return li;
    }),
  );
}

function feedItem(e: FeedItem) {
  const li = document.createElement("li");
  const who = document.createElement("strong");
  who.textContent = e.nickname;
  const time = document.createElement("time");
  time.textContent = hhmm(e.at);
  if (e.type === "bingo") {
    li.classList.add("feed-bingo");
    li.append(who, " got BINGO! ", time);
  } else {
    const word = document.createElement("em");
    word.textContent = e.word ?? "";
    li.append(who, e.type === "mark" ? " tapped " : " un-tapped ", word, " at ", time);
  }
  return li;
}

function prependFeed(items: FeedItem[]) {
  const ul = $("feed");
  ul.prepend(...items.map(feedItem));
  while (ul.children.length > 100) ul.lastElementChild!.remove();
}

// ---------- feedback ----------

let toastTimer: number | undefined;
function toast(msg: string) {
  const el = $("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3500);
}

function celebrate() {
  $("live").textContent = "Bingo!";
  navigator.vibrate?.([80, 60, 160]);
  const box = $("celebrate");
  box.hidden = false;
  // Gold leaf and dollar-green bills. Lots of them. The most confetti.
  const colours = ["#f9e27d", "#e2b33c", "#fff4b8", "#b8862b", "#2f7d32"];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement("i");
    c.className = "confetti";
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = colours[i % colours.length]!;
    c.style.animationDelay = `${Math.random() * 0.6}s`;
    box.append(c);
  }
  const close = () => {
    box.hidden = true;
    box.querySelectorAll(".confetti").forEach((n) => n.remove());
  };
  box.onclick = close;
  setTimeout(close, 4000);
}

// ---------- tapping ----------

async function tap(btn: HTMLButtonElement) {
  if (!active) return;
  const cell = Number(btn.dataset.cell);
  const want = !isMarked(marks, cell);
  marks = setCell(marks, cell, want); // optimistic
  render();
  navigator.vibrate?.(15);
  inFlight++;
  try {
    const res = await fetch(`${base}/api/mark`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cell, marked: want }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      marks = setCell(marks, cell, !want);
      if (res.status === 409 && body.code === "ended") active = false;
      if (res.status === 401 || res.status === 403) location.reload();
      toast(body.error ?? "That didn't work. Try again.");
      return;
    }
    if (inFlight === 1) marks = body.marks;
    bingoAt = body.bingoAt;
    if (body.newBingo) {
      celebrate();
      void poll(); // let the leaderboard catch up right away
    }
    lastChange = Date.now();
  } catch {
    marks = setCell(marks, cell, !want);
    toast("Network problem. Tap again.");
  } finally {
    inFlight--;
    render();
  }
}

for (const el of tapCells) el.addEventListener("click", () => void tap(el));

// ---------- polling (only while visible, backs off when idle) ----------

function interval(): number | null {
  if (!active) return null;
  const idle = Date.now() - lastChange;
  if (idle < 10 * 60_000) return 30_000;
  if (idle < 60 * 60_000) return 120_000;
  return 300_000;
}

function schedule() {
  clearTimeout(timer);
  const ms = interval();
  if (ms !== null && !document.hidden) timer = setTimeout(() => void poll(), ms);
}

async function poll() {
  clearTimeout(timer);
  if (document.hidden) return;
  try {
    const res = await fetch(`${base}/api/state?v=${version}&after=${after}`, { cache: "no-store" });
    if (res.status === 200) apply((await res.json()) as StateResponse);
    else if (res.status === 401) location.reload();
  } catch {
    /* offline: try again next tick */
  }
  schedule();
}

function apply(d: StateResponse) {
  if (d.me.removed) {
    location.reload();
    return;
  }
  if (version !== -1 && d.version !== version) lastChange = Date.now();
  version = d.version;
  endsAt = d.endsAt;
  endedAt = d.endedAt;
  active = d.active;
  if (inFlight === 0) marks = d.me.marks;
  bingoAt = d.me.bingoAt;
  renderLeaderboard(d.leaderboard);
  if (d.feed.length) {
    prependFeed(d.feed);
    after = Math.max(after, ...d.feed.map((e) => e.id));
  }
  render();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearTimeout(timer);
  else void poll();
});

// ---------- tabs ----------

const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
for (const tab of tabs) {
  tab.addEventListener("click", () => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      $(t.getAttribute("aria-controls")!).hidden = !on;
    }
    if (tab.id === "tab-card") fitAll();
  });
}

// ---------- suggest a word ----------

const form = $<HTMLFormElement>("suggest-form");
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>("suggest-text");
  const msg = $("suggest-msg");
  try {
    const res = await fetch(`${base}/api/words`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: input.value }),
    });
    const body = await res.json();
    msg.textContent = body.message ?? body.error ?? "";
    if (res.ok) input.value = "";
  } catch {
    msg.textContent = "Network problem. Try again.";
  }
});

// ---------- fit long words into their cells ----------

function fitAll() {
  for (const cell of allCells) {
    const span = cell.firstElementChild as HTMLElement;
    span.style.fontSize = "";
    let size = parseFloat(getComputedStyle(span).fontSize);
    const maxW = cell.clientWidth - 6;
    const maxH = cell.clientHeight - 6;
    while ((span.scrollWidth > maxW || span.scrollHeight > maxH) && size > 9) {
      size -= 1;
      span.style.fontSize = `${size}px`;
    }
    cell.classList.toggle("tight", span.scrollWidth > maxW);
  }
}

let resizeTimer: number | undefined;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(fitAll, 100);
});

// ---------- start ----------

render();
fitAll();
setInterval(renderTimer, 30_000);
void poll();
