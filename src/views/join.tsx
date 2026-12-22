import { NICK_MAX } from "../limits";
import { ErrorNote, Page } from "./layout";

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
        <label for="nickname">Nickname (1–{NICK_MAX} characters)</label>
        <input
          id="nickname"
          name="nickname"
          maxlength={NICK_MAX}
          required
          autofocus
          autocomplete="nickname"
          value={props.value}
        />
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
        Save this personal link. If this browser forgets you, it is the only way back to your card. Don't share it:
        anyone with it can play as you.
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
