import { raw } from "hono/html";
import { ErrorNote, Layout, Page } from "./layout";
import { FREE_INDEX, isMarked } from "../lib/bingo";
import { CUSTOM_WORDS_INPUT_MAX } from "../routes/validate";

export function LandingPage(props: { error?: string; words?: string }) {
  return (
    <Page title="Start">
      <h1>Buzzword Bingo</h1>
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
      <h1>Your gameday</h1>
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
        <a class="btn btn-big" href={`/g/${props.gid}`}>
          Play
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
          <p class="burst">BINGO!</p>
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
