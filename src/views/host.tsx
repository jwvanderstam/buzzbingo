import { raw } from "hono/html";
import { Page } from "./layout";

export function HostPage(props: {
  gid: string;
  code: string;
  shareUrl: string;
  qrSvg: string;
  hostResumeUrl: string;
  active: boolean;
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
        <p class="code" role="img" aria-label={`Join code ${props.code.split("").join(" ")}`}>
          {props.code}
        </p>
        {props.locked && (
          <p class="error">Code entry is locked after too many wrong attempts. Regenerate the code to unlock.</p>
        )}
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
          <form
            method="post"
            action={`/g/${props.gid}/host/end`}
            class="inline"
            data-confirm="End the game for everyone now?"
          >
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
                  <form
                    method="post"
                    action={`/g/${props.gid}/host/players/${p.id}/remove`}
                    class="inline"
                    data-confirm={`Remove ${p.nickname}?`}
                  >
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
