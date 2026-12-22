import { $, el } from "./dom";

const TOAST_MS = 3500;
const CELEBRATE_MS = 4000;
const CONFETTI = 70;
/** Gold leaf and dollar-green bills. Lots of them. The most confetti. */
const COLOURS = ["#f9e27d", "#e2b33c", "#fff4b8", "#b8862b", "#2f7d32"];

let toastTimer: number | undefined;

export function toast(message: string) {
  const box = $("toast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), TOAST_MS);
}

export const vibrate = (pattern: number | number[]) => void navigator.vibrate?.(pattern);

export function celebrate() {
  $("live").textContent = "Bingo!";
  vibrate([80, 60, 160]);
  const box = $("celebrate");
  box.hidden = false;
  box.append(...Array.from({ length: CONFETTI }, (_, i) => confetti(COLOURS[i % COLOURS.length]!)));
  const close = () => {
    box.hidden = true;
    for (const piece of box.querySelectorAll(".confetti")) piece.remove();
  };
  box.onclick = close;
  setTimeout(close, CELEBRATE_MS);
}

function confetti(colour: string) {
  const piece = el("i", "confetti");
  piece.style.left = `${Math.random() * 100}%`;
  piece.style.background = colour;
  piece.style.animationDelay = `${Math.random() * 0.6}s`;
  return piece;
}
