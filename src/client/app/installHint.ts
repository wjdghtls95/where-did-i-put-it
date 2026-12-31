import { isLive } from "../../shared/domain/lifecycle";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";

export type Platform = "ios" | "android" | "desktop" | "other";

/** What the hint says. `none` means nothing is shown. */
export type InstallHint =
  | "none"
  | "ios-steps"
  | "install-button"
  | "android-menu"
  | "open-in-browser"
  | "safari-dock";

/** The parts of the browser that tell what device this is. */
export type DeviceInfo = { userAgent: string; maxTouchPoints: number };

/**
 * iPhone or iPad, an Android phone, a computer (Windows, Mac, Linux, a Chromebook), or something
 * else that is not recognised. An iPad that shows the desktop site calls itself a Mac, and only
 * its touch screen gives it away.
 */
export function detectPlatform(device: DeviceInfo): Platform {
  const { userAgent, maxTouchPoints } = device;

  if (/iPhone|iPad|iPod/.test(userAgent)) {
    return "ios";
  }

  if (/Android/.test(userAgent)) {
    return "android";
  }

  const touch = maxTouchPoints > clientConfig.install.touchPointsOfTouchScreen;

  if (/Macintosh/.test(userAgent) && touch) {
    return "ios";
  }

  return clientConfig.install.desktopMarkers.some((marker) =>
    userAgent.includes(marker),
  )
    ? "desktop"
    : "other";
}

/**
 * True for Safari on a Mac. Safari has no install button; it adds an app through its File menu
 * (the Dock). Other browsers write "Safari" in their user agent too, so they are ruled out.
 */
export function isMacSafari(userAgent: string): boolean {
  return (
    userAgent.includes("Macintosh") &&
    userAgent.includes("Safari/") &&
    !clientConfig.install.notSafariMarkers.some((marker) =>
      userAgent.includes(marker),
    )
  );
}

/**
 * True when the page is open in the browser built into a chat or social app (KakaoTalk, Instagram
 * and the like). Such a window cannot add the app to the home screen.
 */
export function isInAppBrowser(userAgent: string): boolean {
  return clientConfig.install.inAppMarkers.some((marker) =>
    userAgent.includes(marker),
  );
}

/** The parts of the browser that say how the page was opened. */
export type DisplayInfo = {
  navigator: { standalone?: boolean };
  matchMedia: (query: string) => { matches: boolean };
  /** True inside the installed app, which needs no adding to the home screen. */
  native?: boolean;
};

const STANDALONE_QUERY = "(display-mode: standalone)";

/**
 * True when the app is opened from the home screen. An iPhone says so with its own property, other
 * browsers with the display-mode media query. A browser that cannot answer counts as a plain tab.
 */
export function isStandalone(display: DisplayInfo): boolean {
  if (display.native === true || display.navigator.standalone === true) {
    return true;
  }

  try {
    return display.matchMedia(STANDALONE_QUERY).matches;
  } catch {
    return false;
  }
}

/** The version a Safari user agent gives, as in "Version/17.5", or nothing. */
const SAFARI_VERSION = /\bVersion\/(\d+)/;

/**
 * True for Safari on a Mac that can add a web page to the Dock. That needs macOS Sonoma 14, and a
 * Safari user agent always writes the Mac as 10_15_7, so the Safari version is what tells: 17 came
 * with Sonoma. (Safari 17 also exists for the two macOS versions before, which cannot do it: the
 * hint says what to do when the menu entry is missing.) With no readable version, the answer is no.
 */
export function canAddToDock(userAgent: string): boolean {
  if (!isMacSafari(userAgent)) {
    return false;
  }

  const version = Number(SAFARI_VERSION.exec(userAgent)?.[1]);

  return version >= clientConfig.install.dockMinSafariVersion;
}

export type InstallHintInput = {
  /** True when the app is already opened from the home screen. */
  standalone: boolean;
  platform: Platform;
  inApp: boolean;
  /** True for Safari on a Mac that can add a web page to the Dock (File menu). */
  canAddToDock: boolean;
  /** True when the browser has offered a one-tap install (Chrome on Android, Chrome and Edge on a computer). */
  canPromptInstall: boolean;
  /** When the person last chose "later", if ever. */
  dismissedAt: number | undefined;
  now: number;
  reshowAfterMs: number;
};

/**
 * Which hint to show. Nothing is shown to a computer, to an app that is already installed, or to
 * someone who said "later" recently. A time in the future (a clock that was wrong) does not count
 * as a dismissal, or the hint could stay hidden for ever.
 */
export function installHintFor(input: InstallHintInput): InstallHint {
  if (input.standalone || input.platform === "other") {
    return "none";
  }

  const { dismissedAt } = input;

  if (dismissedAt !== undefined && dismissedAt <= input.now) {
    if (input.now - dismissedAt < input.reshowAfterMs) {
      return "none";
    }
  }

  // A computer: the install button if the browser offers one, Safari's menu steps if it is Safari,
  // and nothing otherwise (Firefox cannot install an app; an installed one needs nothing).
  if (input.platform === "desktop") {
    if (input.canPromptInstall) {
      return "install-button";
    }

    return input.canAddToDock ? "safari-dock" : "none";
  }

  if (input.inApp) {
    return "open-in-browser";
  }

  if (input.platform === "ios") {
    return "ios-steps";
  }

  return input.canPromptInstall ? "install-button" : "android-menu";
}

/**
 * True when at least one item is saved (and not deleted). A browser tab and the home-screen app
 * keep their records apart on an iPhone, so such a person must carry them over by a backup.
 */
export async function hasSavedRecords(repo: Repository): Promise<boolean> {
  return (await repo.listRecords()).some(isLive);
}

/** The time the hint was last put off, or nothing if it never was. */
export async function readDismissedAt(
  repo: Repository,
): Promise<number | undefined> {
  const value = await repo.getMeta(clientConfig.install.dismissedKey);

  return typeof value === "number" ? value : undefined;
}

export async function markDismissed(
  repo: Repository,
  now: number,
): Promise<void> {
  await repo.putMeta(clientConfig.install.dismissedKey, now);
}
