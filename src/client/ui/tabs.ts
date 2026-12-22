import { el } from "./dom";

/** The screens, in the order of the bar at the bottom. Finding comes first: it is why the app exists. */
export const TAB_NAMES = ["find", "add", "settings"] as const;
export type TabName = (typeof TAB_NAMES)[number];

/** The tab one step along, going around at the ends. */
export function moveTab(current: TabName, step: 1 | -1): TabName {
  const index = TAB_NAMES.indexOf(current);
  const next = (index + step + TAB_NAMES.length) % TAB_NAMES.length;
  return TAB_NAMES[next] ?? current;
}

/** The bar at the bottom and the screens it switches between. `onShow` runs when a screen opens. */
export function setupTabs(onShow: (tab: TabName) => void = () => undefined): {
  select(tab: TabName): void;
} {
  let current: TabName = TAB_NAMES[0];

  function select(tab: TabName): void {
    current = tab;
    for (const name of TAB_NAMES) {
      const selected = name === tab;
      const button = el<HTMLButtonElement>(`tab-${name}`);
      button.setAttribute("aria-selected", String(selected));
      // Only the open tab is a stop of the Tab key; the arrow keys move between tabs.
      button.tabIndex = selected ? 0 : -1;
      el<HTMLElement>(`view-${name}`).hidden = !selected;
    }
    window.scrollTo(0, 0);
    onShow(tab);
  }

  for (const name of TAB_NAMES) {
    const button = el<HTMLButtonElement>(`tab-${name}`);
    button.addEventListener("click", () => select(name));
    button.addEventListener("keydown", (event) => {
      const step =
        event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (step !== 0) {
        event.preventDefault();
        const next = moveTab(current, step);
        select(next);
        el<HTMLButtonElement>(`tab-${next}`).focus();
      }
    });
  }

  return { select };
}
