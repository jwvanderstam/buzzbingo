export const MINUTE = 60_000;

/** Time of day in the viewer's own time zone and notation. */
export const timeOfDay = (t: number | Date) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function timeLeft(endsAt: number): string {
  const mins = Math.max(1, Math.ceil((endsAt - Date.now()) / MINUTE));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m left` : `${mins}m left`;
}
