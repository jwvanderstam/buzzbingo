import { raw } from "hono/html";
import type { HostScreenState } from "../contract";
import { Layout } from "./layout";

/** Projector view for the host: join info on the left, live leaderboard and feed on the right. */
export function HostScreenPage(props: { state: HostScreenState; code: string; qrSvg: string; active: boolean }) {
  const { state } = props;
  return (
    <Layout title="Live · Buzzword Bingo" bodyClass="screen" script="host-screen">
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
