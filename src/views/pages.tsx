import { raw } from "hono/html";
import { ErrorNote, Layout, Page } from "./layout";
import { FREE_INDEX, isMarked } from "../lib/bingo";
import type { Results, TimelineEntry } from "../lib/results";
import { CUSTOM_WORDS_INPUT_MAX } from "../routes/validate";

export function LandingPage(props: { error?: string; words?: string }) {
  return (
    <Page title="Start">
      <img class="mascot hero-mascot" src="/img/mascot.svg" alt="" width="176" height="200" />
      <h1>Tremendous Bingo</h1>
      <p class="tagline">The best buzzword bingo. Maybe ever. Everybody says so.</p>
      <p>Play bingo with the buzzwords from your next meeting. Start a gameday, share the link and code, and tap a word when you hear it.</p>
      <ErrorNote text={props.error} />
      <form method="post" action="/gamedays">
        <details open={props.words ? true : undefined}>
          <summary>Use your own words (optional)</summary>
          <label for="words">One word or phrase per line</label>
          <textarea id="words" name="words" rows={8} maxlength={CUSTOM_WORDS_INPUT_MAX} aria-describedby="words-help">
            {props.words ?? ""}
          </textarea>
          <p id="words-help" class="muted">
            At least 24 different words, at most 200, each up to 40 characters. Leave empty to use the shared word list.
          </p>
        </details>
        <button class="btn btn-big" type="submit">
          Start a gameday
        </button>
      </form>
      <p class="muted">No accounts. A gameday stays open for 24 hours.</p>
    </Page>
  );
}

export function HostPage(props: {
  gid: string;
  code: string;
  shareUrl: string;
  qrSvg: string;
  hostResumeUrl: string;
  active: boolean;
  endsAt: number;
  locked: boolean;
  players: { id: string; nickname: string; removed: boolean }[];
}) {
  return (
    <Page title="Host" script="forms">
      <h1>Your Gameday. Very Classy.</h1>
      {!props.active && <p class="notice">This gameday has ended. Results stay viewable.</p>}
      <section class="share">
        <h2>Share this</h2>
        <label for="share-link">Link</label>
        <div class="copy-row">
          <input id="share-link" readonly value={props.shareUrl} />
          <button class="btn" type="button" data-copy="share-link">
            Copy
          </button>
        </div>
        <p class="code-label">Code</p>
        <p class="code" aria-label={`Join code ${props.code.split("").join(" ")}`}>
          {props.code}
        </p>
        {props.locked && <p class="error">Code entry is locked after too many wrong attempts. Regenerate the code to unlock.</p>}
        <div class="qr" role="img" aria-label="QR code for the link">
          {raw(props.qrSvg)}
        </div>
        <p class="muted">Share the code separately from the link (say it out loud, or post it in another channel).</p>
      </section>
      <p>
        {props.active ? (
          <a class="btn btn-big" href={`/g/${props.gid}`}>
            Play
          </a>
        ) : (
          <a class="btn btn-big" href={`/g/${props.gid}/results`}>
            See the results
          </a>
        )}
      </p>
      <p>
        <a class="btn" href={`/g/${props.gid}/host/screen`} target="_blank" rel="noopener">
          Open the projector screen
        </a>
      </p>
      {props.active && (
        <section>
          <h2>Host controls</h2>
          <form method="post" action={`/g/${props.gid}/host/code`} class="inline">
            <button class="btn" type="submit">
              New join code
            </button>
          </form>
          <form method="post" action={`/g/${props.gid}/host/end`} class="inline" data-confirm="End the game for everyone now?">
            <button class="btn btn-danger" type="submit">
              End game now
            </button>
          </form>
        </section>
      )}
      <section>
        <h2>Players ({props.players.filter((p) => !p.removed).length})</h2>
        <ul class="players">
          {props.players.map((p) => (
            <li>
              <span class={p.removed ? "removed" : ""}>{p.nickname}</span>
              {p.removed ? (
                <span class="muted"> removed</span>
              ) : (
                props.active && (
                  <form method="post" action={`/g/${props.gid}/host/players/${p.id}/remove`} class="inline" data-confirm={`Remove ${p.nickname}?`}>
                    <button class="btn btn-small" type="submit">
                      Remove
                    </button>
                  </form>
                )
              )}
            </li>
          ))}
        </ul>
      </section>
      <details>
        <summary>Host recovery link</summary>
        <p class="muted">Keep this private. It restores host controls if you lose this browser's cookies.</p>
        <div class="copy-row">
          <input id="host-link" readonly value={props.hostResumeUrl} />
          <button class="btn" type="button" data-copy="host-link">
            Copy
          </button>
        </div>
      </details>
    </Page>
  );
}

export function CodePage(props: { gid: string; error?: string }) {
  return (
    <Page title="Join">
      <h1>Join the gameday</h1>
      <form method="post" action={`/g/${props.gid}/code`}>
        <label for="code">Enter the 4-digit code</label>
        <input
          id="code"
          name="code"
          class="code-input"
          inputmode="numeric"
          pattern="[0-9]{4}"
          maxlength={4}
          autocomplete="one-time-code"
          required
          autofocus
        />
        <ErrorNote text={props.error} />
        <button class="btn btn-big" type="submit">
          Continue
        </button>
      </form>
    </Page>
  );
}

export function NicknamePage(props: { gid: string; error?: string; value?: string }) {
  return (
    <Page title="Nickname">
      <h1>Pick a nickname</h1>
      <form method="post" action={`/g/${props.gid}/join`}>
        <label for="nickname">Nickname (1–20 characters)</label>
        <input id="nickname" name="nickname" maxlength={20} required autofocus autocomplete="nickname" value={props.value} />
        <ErrorNote text={props.error} />
        <button class="btn btn-big" type="submit">
          Get my card
        </button>
      </form>
    </Page>
  );
}

export function WelcomePage(props: { gid: string; nickname: string; resumeUrl: string }) {
  return (
    <Page title="You're in" script="forms">
      <h1>You're in, {props.nickname}!</h1>
      <p>
        Save this personal link. If this browser forgets you, it is the only way back to your card. Don't share it: anyone with it can
        play as you.
      </p>
      <div class="copy-row">
        <input id="resume-link" readonly value={props.resumeUrl} />
        <button class="btn" type="button" data-copy="resume-link">
          Copy
        </button>
      </div>
      <p>
        <a class="btn btn-big" href={`/g/${props.gid}`}>
          Start playing
        </a>
      </p>
    </Page>
  );
}

export function ResumePage(props: { gid: string }) {
  return (
    <Page title="Resuming" script="resume">
      <h1>Resuming…</h1>
      <p id="resume-status" data-gid={props.gid}>
        One moment.
      </p>
      <noscript>
        <p class="error">This link needs JavaScript.</p>
      </noscript>
    </Page>
  );
}

export function RemovedPage(props: { gid: string }) {
  return (
    <Page title="Removed">
      <h1>You were removed</h1>
      <p>The host removed you from this gameday. You can rejoin with the code under a new nickname.</p>
      <form method="post" action={`/g/${props.gid}/leave`}>
        <button class="btn" type="submit">
          Rejoin
        </button>
      </form>
    </Page>
  );
}

export interface PlayState {
  gid: string;
  playerId: string;
  marks: number;
  endsAt: number;
  endedAt: number | null;
  bingoAt: number | null;
  bingoLine: number | null;
}

export function PlayPage(props: { state: PlayState; card: string[]; active: boolean }) {
  const { state, card, active } = props;
  return (
    <Layout title="Buzzword Bingo" bodyClass="play" script="play">
      <div id="app" class="app" data-state={JSON.stringify(state)}>
        <header class="bar">
          <span id="timer" class="timer">
            {active ? "" : "Game over"}
          </span>
          <span id="bingo-pill" class={state.bingoAt ? "pill pill-win" : "pill"}>
            {state.bingoAt ? "★ BINGO" : "No bingo yet"}
          </span>
        </header>
        <main class="panels">
          <section id="panel-card" class="panel panel-card" role="tabpanel" aria-labelledby="tab-card">
            <div class="card" role="group" aria-label="Your bingo card">
              {card.map((word, i) =>
                i === FREE_INDEX ? (
                  <button type="button" class="cell free" aria-pressed="true" disabled>
                    <span>FREE</span>
                  </button>
                ) : (
                  <button type="button" class="cell" data-cell={i} aria-pressed={isMarked(state.marks, i) ? "true" : "false"} disabled={!active}>
                    <span>{word}</span>
                  </button>
                ),
              )}
            </div>
          </section>
          <section id="panel-board" class="panel panel-scroll" role="tabpanel" aria-labelledby="tab-board" hidden>
            <p id="results-link" class="notice" hidden={active}>
              The game is over. <a href={`/g/${state.gid}/results`}>See the results</a>
            </p>
            <h2>Leaderboard</h2>
            <ol id="leaderboard" class="leaderboard"></ol>
            <h2>Feed</h2>
            <ul id="feed" class="feed"></ul>
          </section>
          <section id="panel-suggest" class="panel panel-scroll" role="tabpanel" aria-labelledby="tab-suggest" hidden>
            <h2>Suggest a word</h2>
            <form id="suggest-form">
              <label for="suggest-text">Buzzword (max 40 characters)</label>
              <input id="suggest-text" name="text" maxlength={40} required disabled={!active} />
              <button class="btn" type="submit" disabled={!active}>
                Send
              </button>
              <p id="suggest-msg" role="status"></p>
            </form>
            <p class="muted">Suggestions are reviewed before they show up in new gamedays.</p>
          </section>
        </main>
        <nav class="tabs" role="tablist" aria-label="Sections">
          <button type="button" id="tab-card" role="tab" aria-selected="true" aria-controls="panel-card">
            Card
          </button>
          <button type="button" id="tab-board" role="tab" aria-selected="false" aria-controls="panel-board">
            Leaderboard
          </button>
          <button type="button" id="tab-suggest" role="tab" aria-selected="false" aria-controls="panel-suggest">
            Suggest
          </button>
        </nav>
        <div id="celebrate" class="celebrate" hidden>
          <img class="mascot" src="/img/mascot.svg" alt="" width="192" height="218" />
          <p class="burst">BINGO!</p>
          <p class="burst-sub">Tremendous. Huge.</p>
        </div>
        <div id="toast" class="toast" role="status" hidden></div>
        <div id="live" class="sr-only" aria-live="assertive"></div>
      </div>
    </Layout>
  );
}

export function AdminLoginPage(props: { error?: string }) {
  return (
    <Page title="Admin">
      <h1>Admin</h1>
      <form method="post" action="/admin/login">
        <label for="token">Admin token</label>
        <input id="token" name="token" type="password" required autocomplete="current-password" />
        <ErrorNote text={props.error} />
        <button class="btn" type="submit">
          Sign in
        </button>
      </form>
    </Page>
  );
}

export function AdminWordsPage(props: {
  status: string;
  counts: Record<string, number>;
  words: { id: number; text: string; submitted_by: string | null }[];
  message?: string;
  error?: string;
  weakToken?: boolean;
}) {
  const tabs = ["pending", "approved", "rejected"] as const;
  return (
    <Page title="Admin" script="forms">
      <h1>Word pool</h1>
      <nav class="admin-tabs">
        {tabs.map((t) => (
          <a href={`/admin?status=${t}`} aria-current={props.status === t ? "page" : undefined}>
            {t} ({props.counts[t] ?? 0})
          </a>
        ))}
        <form method="post" action="/admin/logout" class="inline">
          <button class="btn btn-small" type="submit">
            Sign out
          </button>
        </form>
      </nav>
      {props.weakToken && (
        <p class="error" role="alert">
          The admin token is short enough to guess. Replace the ADMIN_TOKEN secret with a long random one.
        </p>
      )}
      {props.message && <p class="notice" role="status">{props.message}</p>}
      <ErrorNote text={props.error} />
      <form id="bulk" method="post" action="/admin/words/bulk">
        <input type="hidden" name="status" value={props.status} />
        <div class="bulk-actions">
          <label>
            <input type="checkbox" id="select-all" /> Select all
          </label>
          <button class="btn btn-small" name="action" value="approve" type="submit">
            Approve
          </button>
          <button class="btn btn-small" name="action" value="reject" type="submit">
            Reject
          </button>
          <button class="btn btn-small btn-danger" name="action" value="delete" type="submit" data-confirm="Delete the selected words?">
            Delete
          </button>
        </div>
      </form>
      {props.words.length === 0 ? (
        <p class="muted">No {props.status} words.</p>
      ) : (
        <table class="words">
          <tbody>
            {props.words.map((w) => (
              <tr>
                <td>
                  <input type="checkbox" name="ids" value={String(w.id)} form="bulk" aria-label={`Select ${w.text}`} />
                </td>
                <td>
                  <form method="post" action={`/admin/words/${w.id}`} class="edit">
                    <input type="hidden" name="status" value={props.status} />
                    <input name="text" value={w.text} maxlength={40} required aria-label="Word text" />
                    <button class="btn btn-small" type="submit">
                      Save
                    </button>
                  </form>
                </td>
                <td class="muted">{w.submitted_by ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Page>
  );
}

export interface HostScreenState {
  gid: string;
  joinUrl: string;
}

/** Projector view for the host: join info on the left, live leaderboard and feed on the right. */
export function HostScreenPage(props: { state: HostScreenState; code: string; qrSvg: string; active: boolean }) {
  const { state } = props;
  return (
    <Layout title="Live · Buzzword Bingo" bodyClass="screen" script="host">
      <div id="screen" class="screen-grid" data-state={JSON.stringify(state)}>
        <section class="screen-join" aria-label="How to join">
          <img class="mascot" src="/img/mascot.svg" alt="" width="160" height="182" />
          <p class="screen-brand">Tremendous Bingo</p>
          <div class="qr screen-qr" role="img" aria-label="QR code for the link">
            {raw(props.qrSvg)}
          </div>
          <p class="screen-url">{state.joinUrl.replace(/^https?:\/\//, "")}</p>
          <p class="code-label">Code</p>
          <p id="screen-code" class="code screen-code" data-code={props.code}>
            {props.code}
          </p>
          <p id="screen-locked" class="error" hidden>
            Code entry is locked. Make a new code on the host page.
          </p>
          <button id="toggle-code" type="button" class="btn btn-small screen-toggle" aria-pressed="false">
            Hide code
          </button>
        </section>
        <section class="screen-live" aria-label="Live game">
          <header class="screen-head">
            <h1 id="screen-status">{props.active ? "Live" : "Game over"}</h1>
            <span id="screen-timer" class="screen-timer"></span>
            <span id="screen-count" class="screen-timer"></span>
          </header>
          <p id="screen-over" class="screen-over" hidden={props.active}>
            The game is over. <a href={`/g/${state.gid}/results`}>Show the results</a>
          </p>
          <div class="screen-cols">
            <div>
              <h2>Leaderboard</h2>
              <ol id="screen-board" class="screen-board"></ol>
            </div>
            <div>
              <h2>Just heard</h2>
              <ul id="screen-feed" class="screen-feed" aria-live="polite"></ul>
            </div>
          </div>
          <p id="screen-net" class="muted" role="status"></p>
        </section>
      </div>
    </Layout>
  );
}

const clock = (t: number) => {
  const d = new Date(t);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
};
/** Server renders UTC; forms.ts rewrites it to the viewer's local time. */
const LocalTime = (props: { at: number }) => (
  <time datetime={new Date(props.at).toISOString()} data-local="">
    {clock(props.at)}
  </time>
);
const elapsed = (from: number, at: number) => {
  const mins = Math.max(0, Math.round((at - from) / 60000));
  return mins >= 60 ? `+${Math.floor(mins / 60)}h ${mins % 60}m` : `+${mins} min`;
};

function TimelineText(props: { e: TimelineEntry }) {
  const e = props.e;
  switch (e.kind) {
    case "start":
      return <>Gameday started</>;
    case "first-mark":
      return (
        <>
          First buzzword: <strong>{e.word}</strong>, tapped by {e.nickname}
        </>
      );
    case "bingo":
      return (
        <>
          <strong>{e.nickname}</strong> got BINGO{e.place === 1 ? " first" : ` (#${e.place})`}
        </>
      );
    case "end":
      return <>Game over</>;
  }
}

export function ResultsPage(props: { gid: string; results: Results & { partial: boolean }; startedAt: number; isHost: boolean }) {
  const r = props.results;
  const top = r.words[0];
  const maxBucket = Math.max(1, ...r.activity.buckets);
  const W = 240;
  const H = 60;
  const bw = W / Math.max(1, r.activity.buckets.length);
  return (
    <Page title="Results" script="forms">
      <h1>The Greatest Results</h1>
      <p class="muted">
        {r.players} {r.players === 1 ? "player" : "players"}, {r.totalMarks} words tapped in total.
      </p>

      <section class="result-hero" aria-labelledby="most-heard">
        <h2 id="most-heard">Most-heard buzzword</h2>
        {top ? (
          <>
            <p class="hero-word">{top.word}</p>
            <p class="muted">
              Tapped by {top.heardBy} of the {top.onCards} {top.onCards === 1 ? "player" : "players"} who had it on their card.
            </p>
          </>
        ) : (
          <p class="muted">Nobody tapped anything this time.</p>
        )}
        {r.words.length > 1 && (
          <ol class="word-rank" start={2}>
            {r.words.slice(1, 5).map((w) => (
              <li>
                {w.word} <span class="muted">({w.heardBy} of {w.onCards})</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="final-board">
        <h2 id="final-board">Leaderboard</h2>
        {r.leaderboard.length === 0 ? (
          <p class="muted">No players.</p>
        ) : (
          <ol class="leaderboard">
            {r.leaderboard.map((p) => (
              <li>
                <span>{p.nickname}</span>
                <span class="score">
                  {p.bingoAt ? (
                    <span>
                      ★ <LocalTime at={p.bingoAt} /> · {p.markCount}
                    </span>
                  ) : (
                    `${p.markCount} marked`
                  )}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="timeline">
        <h2 id="timeline">Timeline</h2>
        {r.partial && (
          <p class="notice">
            Busy game! The timeline and chart only cover the first part of the game. The leaderboard and buzzword counts above are
            complete.
          </p>
        )}
        <ol class="timeline">
          {r.timeline.map((e) => (
            <li class={`tl-${e.kind}`}>
              <span class="tl-time">
                <LocalTime at={e.at} />
                {e.kind !== "start" && <span class="muted"> {elapsed(props.startedAt, e.at)}</span>}
              </span>
              <span>
                <TimelineText e={e} />
              </span>
            </li>
          ))}
        </ol>
        {r.activity.buckets.length > 0 && (
          <figure class="activity">
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Taps over time, from the first tap to the last">
              {r.activity.buckets.map((n, i) => {
                const h = n === 0 ? 0 : Math.max(2, (n / maxBucket) * (H - 2));
                return (
                  <rect x={(i * bw + 0.5).toFixed(2)} y={(H - h).toFixed(2)} width={(bw - 1).toFixed(2)} height={h.toFixed(2)} rx="1">
                    <title>{`${n} ${n === 1 ? "tap" : "taps"}`}</title>
                  </rect>
                );
              })}
            </svg>
            <figcaption class="muted">
              Taps over time, <LocalTime at={r.activity.from} /> to <LocalTime at={r.activity.to} />
            </figcaption>
          </figure>
        )}
      </section>

      <p>
        <a class="btn" href={props.isHost ? `/g/${props.gid}/host` : `/g/${props.gid}`}>
          Back
        </a>
        <a class="btn" href="/">
          Start a new gameday
        </a>
      </p>
    </Page>
  );
}
