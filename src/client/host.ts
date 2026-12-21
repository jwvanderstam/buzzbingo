// Projector screen for the host: polls the host API and shows join info, leaderboard and feed.

interface InitState { gid: string; joinUrl: string }
interface Standing { id: string; nickname: string; markCount: number; bingoAt: number | null }
interface FeedItem { id: number; nickname: string; type: "mark" | "unmark" | "bingo"; word: string | null; at: number }
interface HostState {
  version: string;
  endsAt: number;
  endedAt: number | null;
  active: boolean;
  code: string;
  locked: boolean;
  leaderboard: Standing[];
  feed: FeedItem[];
}

/** Poll every 10 s while things happen; slower when the room goes quiet. 304s cost one row read. */
const FAST_MS = 10_000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const init = JSON.parse($("screen").dataset.state!) as InitState;
const api = `/g/${init.gid}/api/host`;

let version = "";
let after = 0;
let active = true;
let endsAt = 0;
let lastChange = Date.now();
let failures = 0;
let timer: number | undefined;

const hhmm = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function renderBoard(list: Standing[]) {
  $("screen-count").textContent = `${list.length} ${list.length === 1 ? "player" : "players"}`;
  $("screen-board").replaceChildren(
    ...list.slice(0, 10).map((p) => {
      const li = document.createElement("li");
      if (p.bingoAt) li.classList.add("has-bingo");
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = p.nickname;
      const score = document.createElement("span");
      score.className = "score";
      score.textContent = p.bingoAt ? `★ BINGO ${hhmm(p.bingoAt)}` : String(p.markCount);
      li.append(name, score);
      return li;
    }),
  );
}

function feedItem(e: FeedItem) {
  const li = document.createElement("li");
  const who = document.createElement("strong");
  who.textContent = e.nickname;
  if (e.type === "bingo") {
    li.classList.add("feed-bingo");
    li.append(who, " got BINGO!");
  } else {
    const word = document.createElement("em");
    word.textContent = e.word ?? "";
    li.append(word, " · ", who);
  }
  return li;
}

function addFeed(items: FeedItem[]) {
  const ul = $("screen-feed");
  // Un-taps are noise on a big screen; the leaderboard already reflects them.
  ul.prepend(...items.filter((e) => e.type !== "unmark").map(feedItem));
  while (ul.children.length > 12) ul.lastElementChild!.remove();
}

function renderStatus() {
  $("screen-status").textContent = active ? "Live" : "Game over";
  $("screen-over").hidden = active;
}

function renderTimer() {
  const t = $("screen-timer");
  // A gameday that runs out its 24 h doesn't bump the version, so the screen ends it locally.
  if (active && endsAt && Date.now() >= endsAt) {
    active = false;
    clearTimeout(timer);
    renderStatus();
  }
  if (!active) {
    t.textContent = "";
    return;
  }
  const mins = Math.max(1, Math.ceil((endsAt - Date.now()) / 60000));
  t.textContent = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
}

function apply(d: HostState) {
  if (version !== "" && d.version !== version) lastChange = Date.now();
  version = d.version;
  active = d.active;
  endsAt = d.endsAt;
  const code = $("screen-code");
  code.dataset.code = d.code;
  if (!code.classList.contains("concealed")) code.textContent = d.code;
  $("screen-locked").hidden = !d.locked;
  renderStatus();
  renderBoard(d.leaderboard);
  if (d.feed.length) {
    addFeed(d.feed); // newest first, like the server sends it
    after = Math.max(after, ...d.feed.map((e) => e.id));
  }
  renderTimer();
}

function interval(): number | null {
  if (!active) return null;
  const idle = Date.now() - lastChange;
  const base = idle < 10 * 60_000 ? FAST_MS : idle < 60 * 60_000 ? 60_000 : 300_000;
  return Math.min(300_000, base * 2 ** failures);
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
    const res = await fetch(`${api}?v=${version}&after=${after}`, { cache: "no-store" });
    if (res.status === 200) apply((await res.json()) as HostState);
    else if (res.status === 403 || res.status === 404) {
      location.reload();
      return;
    }
    failures = res.ok || res.status === 304 ? 0 : failures + 1;
    $("screen-net").textContent = failures ? "Connection problem, retrying…" : "";
  } catch {
    failures++;
    $("screen-net").textContent = "Connection problem, retrying…";
  }
  schedule();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearTimeout(timer);
  else void poll();
});

// Hide the code when the screen is shared with people who shouldn't join (e.g. a recorded call).
const toggle = $<HTMLButtonElement>("toggle-code");
toggle.addEventListener("click", () => {
  const code = $("screen-code");
  const hide = !code.classList.contains("concealed");
  code.classList.toggle("concealed", hide);
  code.textContent = hide ? "••••" : code.dataset.code!;
  toggle.textContent = hide ? "Show code" : "Hide code";
  toggle.setAttribute("aria-pressed", String(hide));
});

setInterval(renderTimer, 30_000);
void poll();

export {};
