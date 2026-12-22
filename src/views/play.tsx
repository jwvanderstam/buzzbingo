import type { PlayState } from "../contract";
import { FREE_INDEX, isMarked } from "../domain/bingo";
import { FREE } from "../domain/card";
import { WORD_MAX } from "../limits";
import { Layout, Page } from "./layout";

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
            {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields, and lays out differently */}
            <div class="card" role="group" aria-label="Your bingo card">
              {card.map((word, i) =>
                i === FREE_INDEX ? (
                  <button type="button" class="cell free" aria-pressed="true" disabled>
                    <span>{FREE}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    class="cell"
                    data-cell={i}
                    aria-pressed={isMarked(state.marks, i) ? "true" : "false"}
                    disabled={!active}
                  >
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
              <label for="suggest-text">Buzzword (max {WORD_MAX} characters)</label>
              <input id="suggest-text" name="text" maxlength={WORD_MAX} required disabled={!active} />
              <button class="btn" type="submit" disabled={!active}>
                Send
              </button>
              <p id="suggest-msg" role="status"></p>
            </form>
            <p class="muted">Suggestions are reviewed before they show up in new gamedays.</p>
          </section>
        </main>
        <div class="tabs" role="tablist" aria-label="Sections">
          <button type="button" id="tab-card" role="tab" aria-selected="true" aria-controls="panel-card">
            Card
          </button>
          <button type="button" id="tab-board" role="tab" aria-selected="false" aria-controls="panel-board">
            Leaderboard
          </button>
          <button type="button" id="tab-suggest" role="tab" aria-selected="false" aria-controls="panel-suggest">
            Suggest
          </button>
        </div>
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
