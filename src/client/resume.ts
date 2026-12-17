const status = document.getElementById("resume-status")!;
const gid = status.dataset.gid!;
const token = decodeURIComponent(location.hash.slice(1));
history.replaceState(null, "", location.pathname); // keep the token out of history

async function resume() {
  if (!token) {
    status.textContent = "This link is incomplete. Copy the whole link and try again.";
    return;
  }
  try {
    const res = await fetch(`/g/${gid}/resume`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const body = (await res.json()) as { redirect?: string; error?: string };
    if (res.ok && body.redirect) location.replace(body.redirect);
    else status.textContent = body.error ?? "This link didn't work.";
  } catch {
    status.textContent = "Network problem. Reload the page to try again.";
  }
}
void resume();

export {};
