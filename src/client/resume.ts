// Personal and recovery links: hand the token in the URL fragment to the server for a cookie.

import type { ErrorResponse, ResumeResponse } from "../contract";
import { $ } from "./lib/dom";
import { postJson } from "./lib/http";

const status = $("resume-status");
const gid = status.dataset.gid!;
const token = decodeURIComponent(location.hash.slice(1));
history.replaceState(null, "", location.pathname); // keep the token out of history

async function resume() {
  if (!token) {
    status.textContent = "This link is incomplete. Copy the whole link and try again.";
    return;
  }
  try {
    const res = await postJson(`/g/${gid}/resume`, { token });
    const body = (await res.json()) as Partial<ResumeResponse & ErrorResponse>;
    if (res.ok && body.redirect) location.replace(body.redirect);
    else status.textContent = body.error ?? "This link didn't work.";
  } catch {
    status.textContent = "Network problem. Reload the page to try again.";
  }
}
void resume();
