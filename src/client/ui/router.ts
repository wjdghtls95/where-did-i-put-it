import { readDepth, readScreen, type Screen, sameScreen } from "../app/browse";
import { el } from "./dom";

export type Router = {
  /** Shows the screen the browser's history is on (the first one after a plain opening). */
  start(): void;
  /** Goes to a screen, so the phone's back button returns to the one before. */
  open(screen: Screen): void;
  /** Returns to the screen before. */
  back(): void;
  /** Returns to the first screen, however many are open. */
  home(): void;
};

/**
 * Switches between the screens and keeps them in the browser's history, so the back gesture of a
 * phone leaves a screen instead of leaving the app. `onShow` runs each time a screen appears.
 */
export function setupRouter(onShow: (screen: Screen) => void): Router {
  const find = el<HTMLElement>("view-find");
  const add = el<HTMLElement>("view-add");
  const settings = el<HTMLElement>("view-settings");
  const detail = el<HTMLElement>("detail");
  const topbar = el<HTMLElement>("topbar");
  const notices = el<HTMLElement>("notices");

  /** Where the first screen was scrolled to, to come back to the same place. */
  let homeScroll = 0;
  let current: Screen = { screen: "home" };

  function render(screen: Screen): void {
    if (current.screen === "home" && screen.screen !== "home") {
      homeScroll = window.scrollY;
    }
    current = screen;

    const home = screen.screen === "home";
    find.hidden = !home;
    add.hidden = screen.screen !== "add";
    settings.hidden = screen.screen !== "settings";
    detail.hidden =
      screen.screen !== "item" &&
      screen.screen !== "place" &&
      screen.screen !== "places";
    topbar.hidden = !home;
    notices.hidden = !home;
    // The page behind a detail screen must not scroll along with it.
    document.body.style.overflow = detail.hidden ? "" : "hidden";

    onShow(screen);
    window.scrollTo(0, home ? homeScroll : 0);
  }

  function open(screen: Screen): void {
    history.pushState({ ...screen, depth: readDepth(history.state) + 1 }, "");
    render(screen);
  }

  function back(): void {
    if (readScreen(history.state).screen === "home") {
      render({ screen: "home" });
    } else {
      history.back();
    }
  }

  function home(): void {
    const depth = readDepth(history.state);
    if (depth === 0) {
      render({ screen: "home" });
    } else {
      history.go(-depth);
    }
  }

  window.addEventListener("popstate", (event) => {
    const screen = readScreen(event.state);
    // Closing the large photo comes back to the screen already shown.
    if (!sameScreen(screen, current)) {
      render(screen);
    }
  });
  el<HTMLButtonElement>("open-settings").addEventListener("click", () =>
    open({ screen: "settings" }),
  );
  el<HTMLButtonElement>("first-restore").addEventListener("click", () => {
    open({ screen: "settings" });
    // The file chooser opens only from a tap, so it is asked for here, in the same one.
    el<HTMLButtonElement>("backup-import").click();
  });
  for (const node of document.querySelectorAll(".screen-head .back")) {
    node.addEventListener("click", back);
  }

  return {
    start: () => render(readScreen(history.state)),
    open,
    back,
    home,
  };
}
