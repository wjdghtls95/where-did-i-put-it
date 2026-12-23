import {
  detectPlatform,
  hasSavedRecords,
  installHintFor,
  isInAppBrowser,
  isStandalone,
  markDismissed,
  readDismissedAt,
} from "../app/installHint";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";
import { el } from "./dom";
import { installHintTexts } from "./messages";

/** The one-tap install that Chrome on Android offers, which the page may hold and use later. */
type InstallPromptEvent = Event & {
  prompt(): Promise<void>;
};

/** The parts of the browser this needs, passed in so nothing here reaches for a global. */
export type InstallHintEnv = {
  navigator: {
    userAgent: string;
    maxTouchPoints: number;
    standalone?: boolean;
  };
  window: Pick<Window, "addEventListener" | "matchMedia">;
  now: () => number;
};

/**
 * Shows a card that asks the person to add the app to the home screen, when that makes sense:
 * not on a computer, not when it already is on the home screen, and not for a while after "later".
 */
export function setupInstallHint(
  repo: Repository,
  env: InstallHintEnv,
): {
  /** Looks at the saved records again, for when the first one is saved or a backup is loaded. */
  refresh(): Promise<void>;
} {
  const card = el<HTMLElement>("install-hint");
  const title = el<HTMLElement>("install-hint-title");
  const body = el<HTMLElement>("install-hint-body");
  const install = el<HTMLButtonElement>("install-hint-install");
  const later = el<HTMLButtonElement>("install-hint-later");

  const device = env.navigator;
  const platform = detectPlatform(device);
  const inApp = isInAppBrowser(device.userAgent);
  let offered: InstallPromptEvent | undefined;
  let dismissedAt: number | undefined;
  let hasRecords = false;

  function show(): void {
    const hint = installHintFor({
      standalone: isStandalone({
        navigator: env.navigator,
        matchMedia: (query) => env.window.matchMedia(query),
      }),
      platform,
      inApp,
      canPromptInstall: offered !== undefined,
      dismissedAt,
      now: env.now(),
      reshowAfterMs: clientConfig.install.reshowAfterMs,
    });

    if (hint === "none") {
      card.hidden = true;

      return;
    }

    const texts = installHintTexts(hint, hasRecords);

    title.textContent = texts.title;
    body.textContent = texts.body;
    install.hidden = texts.action === undefined;
    install.textContent = texts.action ?? "";
    card.hidden = false;
  }

  // Chrome on Android offers a one-tap install by sending this event. Keep it for the button.
  env.window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    offered = event as InstallPromptEvent;
    show();
  });

  // Once installed, the card is not needed any more.
  env.window.addEventListener("appinstalled", () => {
    card.hidden = true;
  });

  install.addEventListener("click", async () => {
    await offered?.prompt();
    // The event can be used once; if the person declined, the menu text is shown instead.
    offered = undefined;
    show();
  });

  later.addEventListener("click", async () => {
    dismissedAt = env.now();
    card.hidden = true;
    await markDismissed(repo, dismissedAt);
  });

  async function refresh(): Promise<void> {
    hasRecords = await hasSavedRecords(repo);
    show();
  }

  void readDismissedAt(repo).then(async (value) => {
    dismissedAt = value;
    await refresh();
  });

  return { refresh };
}
