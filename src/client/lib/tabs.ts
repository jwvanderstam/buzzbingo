import { $ } from "./dom";

/** Wire up the page's tab bar. `onShow` gets the id of the panel that was opened. */
export function setUpTabs(onShow: (panelId: string) => void) {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const panelOf = (tab: HTMLElement) => tab.getAttribute("aria-controls")!;
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      for (const t of tabs) {
        t.setAttribute("aria-selected", String(t === tab));
        $(panelOf(t)).hidden = t !== tab;
      }
      onShow(panelOf(tab));
    });
  }
}
