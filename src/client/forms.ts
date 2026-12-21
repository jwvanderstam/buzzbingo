// Small progressive enhancements for host, welcome and admin pages.

for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  btn.addEventListener("click", async () => {
    const input = document.getElementById(btn.dataset.copy!) as HTMLInputElement | null;
    if (!input) return;
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      const label = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = label), 1500);
    } catch {
      /* the text stays selected so the user can copy it manually */
    }
  });
}

// Confirmation for destructive forms / buttons.
document.addEventListener("submit", (e) => {
  const form = e.target as HTMLFormElement;
  const submitter = (e as SubmitEvent).submitter as HTMLElement | null;
  const msg = submitter?.dataset.confirm ?? form.dataset.confirm;
  if (msg && !confirm(msg)) e.preventDefault();
});

// Admin: select all checkboxes that belong to the bulk form.
const all = document.getElementById("select-all") as HTMLInputElement | null;
all?.addEventListener("change", () => {
  for (const cb of document.querySelectorAll<HTMLInputElement>('input[name="ids"]')) cb.checked = all.checked;
});

// Server renders times in UTC; show them in the viewer's own time zone.
for (const t of document.querySelectorAll<HTMLTimeElement>("time[data-local]")) {
  const d = new Date(t.dateTime);
  if (!Number.isNaN(d.getTime())) t.textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export {};
