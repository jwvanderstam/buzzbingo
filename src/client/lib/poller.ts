/**
 * Runs `request` now and then again after `interval()` ms, but only while the page is visible.
 * An interval of null stops it.
 */
export function createPoller(request: () => Promise<void>, interval: () => number | null) {
  let timer: number | undefined;
  const stop = () => clearTimeout(timer);

  async function poll() {
    stop();
    if (document.hidden) return;
    await request();
    stop();
    const ms = interval();
    if (ms !== null && !document.hidden) timer = setTimeout(() => void poll(), ms);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else void poll();
  });
  return { poll, stop };
}
