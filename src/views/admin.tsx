import { WORD_STATUSES, type WordStatus } from "../domain/words";
import { WORD_MAX } from "../limits";
import { ErrorNote, Page } from "./layout";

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
  status: WordStatus;
  counts: Record<string, number>;
  words: { id: number; text: string; submitted_by: string | null }[];
  message?: string;
  error?: string;
  weakToken?: boolean;
}) {
  return (
    <Page title="Admin" script="forms">
      <h1>Word pool</h1>
      <nav class="admin-tabs">
        {WORD_STATUSES.map((t) => (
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
      {props.message && (
        <p class="notice" role="status">
          {props.message}
        </p>
      )}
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
          <button
            class="btn btn-small btn-danger"
            name="action"
            value="delete"
            type="submit"
            data-confirm="Delete the selected words?"
          >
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
                    <input name="text" value={w.text} maxlength={WORD_MAX} required aria-label="Word text" />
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
