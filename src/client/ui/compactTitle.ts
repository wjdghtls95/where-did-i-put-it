import { clientConfig } from "../config";
import { el } from "./dom";

/** Once the large title has scrolled away, a small one stays at the top, as iPhone screens do. */
export function setupCompactTitle(): void {
  const bar = el<HTMLElement>("compact-title");
  const topbar = el<HTMLElement>("topbar");
  addEventListener(
    "scroll",
    () => {
      bar.classList.toggle(
        "shown",
        !topbar.hidden && scrollY > clientConfig.ui.compactTitleAfter,
      );
    },
    { passive: true },
  );
}
