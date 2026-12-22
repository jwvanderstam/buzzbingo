import { WORDS_PER_CARD } from "../domain/card";
import { CUSTOM_WORDS_INPUT_MAX, CUSTOM_WORDS_MAX, WORD_MAX } from "../limits";
import { ErrorNote, Page } from "./layout";

export function LandingPage(props: { error?: string; words?: string }) {
  return (
    <Page title="Start">
      <img class="mascot hero-mascot" src="/img/mascot.svg" alt="" width="176" height="200" />
      <h1>Tremendous Bingo</h1>
      <p class="tagline">The best buzzword bingo. Maybe ever. Everybody says so.</p>
      <p>
        Play bingo with the buzzwords from your next meeting. Start a gameday, share the link and code, and tap a word
        when you hear it.
      </p>
      <ErrorNote text={props.error} />
      <form method="post" action="/gamedays">
        <details open={props.words ? true : undefined}>
          <summary>Use your own words (optional)</summary>
          <label for="words">One word or phrase per line</label>
          <textarea id="words" name="words" rows={8} maxlength={CUSTOM_WORDS_INPUT_MAX} aria-describedby="words-help">
            {props.words ?? ""}
          </textarea>
          <p id="words-help" class="muted">
            At least {WORDS_PER_CARD} different words, at most {CUSTOM_WORDS_MAX}, each up to {WORD_MAX} characters.
            Leave empty to use the shared word list.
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
