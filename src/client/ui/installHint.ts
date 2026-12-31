import {
  canAddToDock,
  detectPlatform,
  hasSavedRecords,
  installHintFor,
  isInAppBrowser,
  isStandalone,
  markDismissed,
  readDismissedAt,
} from "../app/installHint";
import type { InstallOffer } from "../app/installOffer";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";
import { el } from "./dom";
import { installHintTexts } from "./messages";

/** The parts of the browser this needs, passed in so nothing here reaches for a global. */
export type InstallHintEnv = {
  navigator: {
    userAgent: string;
    maxTouchPoints: number;
    standalone?: boolean;
  };
  window: Pick<Window, "addEventListener" | "matchMedia">;
  now: () => number;
  /** True inside the installed app. */
  native: boolean;
};

/**
 * Shows a card that asks the person to add the app to the home screen, when that makes sense:
 * not on a computer, not when it already is on the home screen, and not for a while after "later".
 */
export function setupInstallHint(
  repo: Repository,
  env: InstallHintEnv,
  offer: InstallOffer,
): {
  /** Looks at the saved records again, for when the first one is saved or a backup is loaded. */
  refresh(): Promise<void>;
  /** True when this device could be told how to add the app, whether or not "later" was chosen. */
  offered(): boolean;
  /** Shows the card again after "later". */
  reopen(): void;
} {
  const card = el<HTMLElement>("install-hint");
  const title = el<HTMLElement>("install-hint-title");
  const body = el<HTMLElement>("install-hint-body");
  const install = el<HTMLButtonElement>("install-hint-install");
  const later = el<HTMLButtonElement>("install-hint-later");

  const device = env.navigator;
  const platform = detectPlatform(device);
  const inApp = isInAppBrowser(device.userAgent);
  const canDock = canAddToDock(device.userAgent);
  let dismissedAt: number | undefined;
  let hasRecords = false;

  function hintFor(dismissed: number | undefined) {
    return installHintFor({
      // Installed during this visit counts too: the page is still the old tab until it is closed.
      standalone:
        offer.installed() ||
        isStandalone({
          navigator: env.navigator,
          matchMedia: (query) => env.window.matchMedia(query),
          native: env.native,
        }),
      platform,
      inApp,
      canAddToDock: canDock,
      canPromptInstall: offer.available(),
      dismissedAt: dismissed,
      now: env.now(),
      reshowAfterMs: clientConfig.install.reshowAfterMs,
    });
  }

  function show(): void {
    const hint = hintFor(dismissedAt);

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

  // An offer that arrives, or an install that happens, changes what the card says.
  offer.onChange(show);

  install.addEventListener("click", async () => {
    // The offer is used up by this; if the person declined, the menu text is shown instead.
    await offer.prompt();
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

  return {
    refresh,
    offered: () => hintFor(undefined) !== "none",
    reopen() {
      dismissedAt = undefined;
      show();
    },
  };
}
