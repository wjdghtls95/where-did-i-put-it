import { describe, expect, test } from "vitest";
import {
  canAddToDock,
  detectPlatform,
  hasSavedRecords,
  type InstallHintInput,
  installHintFor,
  isInAppBrowser,
  isMacSafari,
  isStandalone,
  markDismissed,
  readDismissedAt,
} from "../../../src/client/app/installHint";
import { clientConfig } from "../../../src/client/config";
import { createMemoryRepository } from "../../../src/client/storage/memory";

/** Real user-agent texts, so detection is checked against what phones really send. */
const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1",
  ipadSafari:
    "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  // An iPad in "desktop site" mode says it is a Mac; only its touch screen gives it away.
  ipadAsMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  macSafari16:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15",
  macSafari17:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
  macSafari18:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  macSafariNoVersion:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15",
  windowsEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
  windowsFirefox:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0",
  linuxChrome:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  chromebook:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  windowsChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  kakaoIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.9.0",
  kakaoAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36;KAKAOTALK 2511160",
  instagramIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.35.108",
  facebookIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0.0.45.108;]",
  naverAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.0.0)",
  lineAndroid:
    "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Line/14.0.0",
} as const;

describe("detectPlatform", () => {
  test.each([
    ["an iPhone in Safari", UA.iphoneSafari, 5, "ios"],
    [
      "an iPhone in Chrome (which is WebKit underneath)",
      UA.iphoneChrome,
      5,
      "ios",
    ],
    ["an iPad", UA.ipadSafari, 5, "ios"],
    ["an iPad showing the desktop site", UA.ipadAsMac, 5, "ios"],
    ["an Android phone", UA.androidChrome, 5, "android"],
    ["a Mac with no touch screen", UA.macChrome, 0, "desktop"],
    ["a Mac in Safari", UA.macSafari, 0, "desktop"],
    ["a Windows computer", UA.windowsChrome, 0, "desktop"],
    ["a Windows computer in Edge", UA.windowsEdge, 0, "desktop"],
    ["a Windows computer in Firefox", UA.windowsFirefox, 0, "desktop"],
    ["a Linux computer", UA.linuxChrome, 0, "desktop"],
    ["a Chromebook", UA.chromebook, 0, "desktop"],
    ["a Windows laptop with a touch screen", UA.windowsChrome, 10, "desktop"],
  ] as const)("%s is %s", (_label, userAgent, maxTouchPoints, expected) => {
    expect(detectPlatform({ userAgent, maxTouchPoints })).toBe(expected);
  });

  test("an empty or unknown user agent is 'other', never a guess", () => {
    expect(detectPlatform({ userAgent: "", maxTouchPoints: 0 })).toBe("other");
    expect(detectPlatform({ userAgent: "curl/8.0", maxTouchPoints: 0 })).toBe(
      "other",
    );
  });

  test("a Mac that reports exactly one touch point is still a Mac", () => {
    // Only more than one point means a touch screen (the iPad); a trackpad can report one.
    expect(detectPlatform({ userAgent: UA.macChrome, maxTouchPoints: 1 })).toBe(
      "desktop",
    );
  });
});

describe("isMacSafari", () => {
  test("is true for Safari on a Mac", () => {
    expect(isMacSafari(UA.macSafari)).toBe(true);
  });

  test.each([
    ["Chrome on a Mac", UA.macChrome],
    ["Edge on Windows", UA.windowsEdge],
    ["Firefox on Windows", UA.windowsFirefox],
    ["Safari on an iPhone", UA.iphoneSafari],
    ["Safari on an iPad", UA.ipadSafari],
    ["Chrome on Android", UA.androidChrome],
    [
      "a web view inside a Mac app (it never says Safari)",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)",
    ],
    ["nothing", ""],
  ])("is false for %s", (_label, userAgent) => {
    expect(isMacSafari(userAgent)).toBe(false);
  });
});

describe("canAddToDock", () => {
  test.each([
    ["Safari 17.5", UA.macSafari],
    ["Safari 17.0, the first version that can", UA.macSafari17],
    ["Safari 18", UA.macSafari18],
  ])("is true for %s on a Mac", (_label, userAgent) => {
    expect(canAddToDock(userAgent)).toBe(true);
  });

  test("is false for Safari 16, which cannot add a web page to the Dock", () => {
    expect(canAddToDock(UA.macSafari16)).toBe(false);
  });

  test("is false when the Safari version cannot be read: a guess would send a person to a menu that is not there", () => {
    expect(canAddToDock(UA.macSafariNoVersion)).toBe(false);
  });

  test.each([
    ["Chrome on a Mac", UA.macChrome],
    ["Edge on Windows", UA.windowsEdge],
    ["Safari on an iPhone", UA.iphoneSafari],
    ["nothing", ""],
  ])("is false for %s", (_label, userAgent) => {
    expect(canAddToDock(userAgent)).toBe(false);
  });
});

describe("isInAppBrowser", () => {
  test.each([
    ["KakaoTalk on iPhone", UA.kakaoIos],
    ["KakaoTalk on Android", UA.kakaoAndroid],
    ["Instagram", UA.instagramIos],
    ["Facebook", UA.facebookIos],
    ["Naver", UA.naverAndroid],
    ["Line", UA.lineAndroid],
  ])("%s is an in-app browser", (_label, userAgent) => {
    expect(isInAppBrowser(userAgent)).toBe(true);
  });

  test.each([
    ["Safari", UA.iphoneSafari],
    ["Chrome on iPhone", UA.iphoneChrome],
    ["Chrome on Android", UA.androidChrome],
    ["Chrome on a Mac", UA.macChrome],
    ["nothing", ""],
  ])("%s is a normal browser", (_label, userAgent) => {
    expect(isInAppBrowser(userAgent)).toBe(false);
  });
});

describe("isStandalone", () => {
  /** A stand-in for the page's media query: it says "yes" only to the one it is told about. */
  const media = (matching: string[]) => (query: string) => ({
    matches: matching.includes(query),
  });

  test("an iPhone says so with its own property", () => {
    expect(
      isStandalone({ navigator: { standalone: true }, matchMedia: media([]) }),
    ).toBe(true);
  });

  test("other browsers say so with the display-mode media query", () => {
    expect(
      isStandalone({
        navigator: {},
        matchMedia: media(["(display-mode: standalone)"]),
      }),
    ).toBe(true);
  });

  test("a browser tab is neither", () => {
    expect(
      isStandalone({ navigator: { standalone: false }, matchMedia: media([]) }),
    ).toBe(false);
    expect(isStandalone({ navigator: {}, matchMedia: media([]) })).toBe(false);
  });

  test("another display mode (the browser's own bar) is not installed", () => {
    expect(
      isStandalone({
        navigator: {},
        matchMedia: media(["(display-mode: browser)"]),
      }),
    ).toBe(false);
  });

  test("a value that is only truthy (not exactly true) does not count", () => {
    expect(
      isStandalone({
        navigator: { standalone: "yes" as unknown as boolean },
        matchMedia: media([]),
      }),
    ).toBe(false);
  });

  test("a browser without the media query still gives an answer", () => {
    expect(
      isStandalone({
        navigator: {},
        matchMedia: () => {
          throw new Error("not supported");
        },
      }),
    ).toBe(false);
  });
});

describe("installHintFor", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = 10 * DAY;
  const base: InstallHintInput = {
    standalone: false,
    platform: "ios",
    inApp: false,
    canAddToDock: false,
    canPromptInstall: false,
    dismissedAt: undefined,
    now,
    reshowAfterMs: 14 * DAY,
  };

  test("an iPhone browser tab is told the steps to add it to the home screen", () => {
    expect(installHintFor(base)).toBe("ios-steps");
  });

  test("an Android browser that offers an install is given an install button", () => {
    expect(
      installHintFor({ ...base, platform: "android", canPromptInstall: true }),
    ).toBe("install-button");
  });

  test("an Android browser that offers nothing is told where the menu entry is", () => {
    expect(installHintFor({ ...base, platform: "android" })).toBe(
      "android-menu",
    );
  });

  test("an app already added to the home screen shows nothing, whatever else is true", () => {
    for (const platform of ["ios", "android", "desktop", "other"] as const) {
      expect(
        installHintFor({
          ...base,
          platform,
          standalone: true,
          inApp: true,
          canPromptInstall: true,
        }),
      ).toBe("none");
    }
  });

  test("a chat app's own browser is told to open the link in the phone's browser", () => {
    expect(installHintFor({ ...base, inApp: true })).toBe("open-in-browser");
    expect(installHintFor({ ...base, platform: "android", inApp: true })).toBe(
      "open-in-browser",
    );
  });

  test("a computer whose browser offers an install is given the install button", () => {
    expect(
      installHintFor({ ...base, platform: "desktop", canPromptInstall: true }),
    ).toBe("install-button");
  });

  test("Safari on a Mac, which offers no install, is told to add it to the Dock", () => {
    expect(
      installHintFor({ ...base, platform: "desktop", canAddToDock: true }),
    ).toBe("safari-dock");
  });

  test("a computer browser that offers nothing and is not Safari gets no hint (Firefox, or already installed)", () => {
    expect(installHintFor({ ...base, platform: "desktop" })).toBe("none");
  });

  test("the install button wins over the Dock steps if both could apply", () => {
    expect(
      installHintFor({
        ...base,
        platform: "desktop",
        canAddToDock: true,
        canPromptInstall: true,
      }),
    ).toBe("install-button");
  });

  test("a computer is never told about the home screen or about a chat app's browser", () => {
    for (const hint of [
      installHintFor({ ...base, platform: "desktop", inApp: true }),
      installHintFor({
        ...base,
        platform: "desktop",
        inApp: true,
        canAddToDock: true,
      }),
    ]) {
      expect(["ios-steps", "open-in-browser", "android-menu"]).not.toContain(
        hint,
      );
    }
  });

  test("an unknown device gets no hint, with or without an offer", () => {
    expect(installHintFor({ ...base, platform: "other" })).toBe("none");
    expect(
      installHintFor({ ...base, platform: "other", canPromptInstall: true }),
    ).toBe("none");
    expect(installHintFor({ ...base, platform: "other", inApp: true })).toBe(
      "none",
    );
  });

  test("a computer's hint can be put off like any other", () => {
    expect(
      installHintFor({
        ...base,
        platform: "desktop",
        canPromptInstall: true,
        dismissedAt: now - 1,
      }),
    ).toBe("none");
  });

  test("a hint that was dismissed stays away for the waiting time", () => {
    expect(installHintFor({ ...base, dismissedAt: now - 1 })).toBe("none");
    expect(installHintFor({ ...base, dismissedAt: now - 14 * DAY + 1 })).toBe(
      "none",
    );
  });

  test("and comes back exactly when the waiting time has passed", () => {
    expect(installHintFor({ ...base, dismissedAt: now - 14 * DAY })).toBe(
      "ios-steps",
    );
    expect(installHintFor({ ...base, dismissedAt: now - 30 * DAY })).toBe(
      "ios-steps",
    );
  });

  test("a dismissal time in the future (a wrong clock) does not hide the hint for ever", () => {
    expect(installHintFor({ ...base, dismissedAt: now + 5 * DAY })).toBe(
      "ios-steps",
    );
  });

  test("a dismissal also covers the chat-app hint", () => {
    expect(installHintFor({ ...base, inApp: true, dismissedAt: now - 1 })).toBe(
      "none",
    );
  });
});

describe("remembering a dismissal", () => {
  test("nothing is remembered at first", async () => {
    expect(await readDismissedAt(createMemoryRepository())).toBeUndefined();
  });

  test("the time of the dismissal is remembered", async () => {
    const repo = createMemoryRepository();

    await markDismissed(repo, 1234);

    expect(await readDismissedAt(repo)).toBe(1234);
  });

  test("a stored value that is not a time counts as nothing", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta(clientConfig.install.dismissedKey, "yesterday");

    expect(await readDismissedAt(repo)).toBeUndefined();
  });

  test("a later dismissal replaces the earlier one", async () => {
    const repo = createMemoryRepository();
    await markDismissed(repo, 1);

    await markDismissed(repo, 2);

    expect(await readDismissedAt(repo)).toBe(2);
  });
});

describe("hasSavedRecords", () => {
  const record = (id: string, extra: object = {}) => ({
    id,
    name: "볼펜",
    placeId: "p1",
    createdAt: 1,
    updatedAt: 1,
    ...extra,
  });

  test("is false for a phone with nothing saved", async () => {
    expect(await hasSavedRecords(createMemoryRepository())).toBe(false);
  });

  test("is true once an item is saved", async () => {
    const repo = createMemoryRepository();
    await repo.putRecord(record("r1"));

    expect(await hasSavedRecords(repo)).toBe(true);
  });

  test("a deleted item does not count: there is nothing a person would miss", async () => {
    const repo = createMemoryRepository();
    await repo.putRecord(record("r1", { deletedAt: 5, updatedAt: 5 }));

    expect(await hasSavedRecords(repo)).toBe(false);
  });

  test("one live item among deleted ones counts", async () => {
    const repo = createMemoryRepository();
    await repo.putRecord(record("r1", { deletedAt: 5, updatedAt: 5 }));
    await repo.putRecord(record("r2"));

    expect(await hasSavedRecords(repo)).toBe(true);
  });

  test("a place with no item yet does not count", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 1 });

    expect(await hasSavedRecords(repo)).toBe(false);
  });
});
