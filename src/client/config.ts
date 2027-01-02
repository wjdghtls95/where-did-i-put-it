import type { Look } from "./app/tidy";
/** Values that only the app on the phone needs. Change a value here, nowhere else. */
export type ClientConfig = {
  camera: {
    facingMode: "environment" | "user";
    /** The size asked from the camera. Without it the camera gives only 640x480. */
    idealWidth: number;
    idealHeight: number;
  };
  image: {
    /** JPEG quality when a photo is saved again, above 0 and at most 1. */
    jpegQuality: number;
  };
  storage: {
    /** The name of the browser database. Changing it hides the saved data. */
    dbName: string;
  };
  sync: {
    /** How long one send may take before it counts as "no connection", in milliseconds. */
    sendTimeoutMs: number;
    /** How long pairing may take before it counts as "cannot reach the server", in milliseconds. */
    pairTimeoutMs: number;
    /** The one key under which the whole connection to the server is kept, so it is written in one step. */
    connectionKey: string;
    /** The key that remembers which server the phone last sent to, even after disconnecting. */
    lastServerKey: string;
    /** The names of the two parts of a pairing link, after the "#". */
    linkFields: { server: string; code: string };
  };
  ui: {
    /** How long the note that something was saved stays on the screen. */
    toastMs: number;
    /** How many places the row on the first screen shows before "all places" is offered. */
    placesInRow: number;
    /** How many tiles the row of other things in the same place has. */
    othersInRow: number;
    /** How far the first screen scrolls before the small title appears, in pixels. */
    compactTitleAfter: number;
    /** How a picture grows out of its card. */
    zoom: { duration: number; easing: string };
    /** How something goes away before the next screen shows. */
    leave: { duration: number; easing: string };
    /** Where something that goes away ends up. */
    sunk: string;
  };
  /** The hint that asks a person to add the app to the home screen. */
  install: {
    /** The key under which the time of the last "later" is kept. */
    dismissedKey: string;
    /** How long a dismissed hint stays away, in milliseconds. */
    reshowAfterMs: number;
    /** Texts in a browser's user agent that mean it is the window inside a chat or social app. */
    inAppMarkers: readonly string[];
    /** More touch points than this means a touch screen (an iPad that says it is a Mac). */
    touchPointsOfTouchScreen: number;
    /** Texts in a browser's user agent that mean a computer (Windows, Mac, Linux, a Chromebook). */
    desktopMarkers: readonly string[];
    /** Other browsers also write "Safari" in their user agent; these tell them apart from Safari. */
    notSafariMarkers: readonly string[];
    /** The first Safari version that comes with a macOS that can add a web page to the Dock (macOS Sonoma 14). */
    dockMinSafariVersion: number;
    /** The name of that macOS version, shown to a person whose Safari lacks the menu entry. */
    dockMinMacOs: string;
  };
  /** How the build's version is read and shown. */
  version: {
    /** The word in the pre-release part ("0.1.0-beta.1") that marks a beta. */
    betaWord: string;
    /** A version longer than this is not a version; it is not shown. */
    maxLength: number;
  };
  /** Passing the app on to a friend. */
  onboarding: {
    /** The meta entry that says the first-run guide was finished or skipped. */
    doneKey: string;
  };
  /** How saved photos are evened out when shown. */
  look: Look;
  share: {
    /** The words that go with the link must fit in a chat bubble: at most this many characters. */
    maxTextLength: number;
    /** Where the web app is published: what the installed app passes on. */
    publicUrl: string;
    /** An address ending like this belongs to a private network (a friend cannot open it). */
    unshareableHostSuffixes: readonly string[];
    /**
     * Private network addresses (home or office networks, the addresses Tailscale gives out), each
     * as the first number and the range of the second: a friend cannot open them.
     */
    privateIpv4Ranges: ReadonlyArray<{
      first: number;
      secondFrom: number;
      secondTo: number;
    }>;
  };
  /** The reminder to make a backup file. */
  backupReminder: {
    /** The key under which the time of the last backup is kept. */
    lastBackupKey: string;
    /** A backup this old, in milliseconds, is no longer counted as recent. */
    staleAfterMs: number;
  };
  /** The backup file the user makes and brings back. */
  backup: {
    /** The start of the file name; the date and the extension follow. */
    fileNamePrefix: string;
    fileExtension: string;
    mime: string;
    /** A bigger file is refused before it is read, so reading it cannot use up the phone's memory. */
    maxFileBytes: number;
  };
  /** What the service worker (the part that lets the app open without internet) keeps and how. */
  serviceWorker: {
    /** The start of the names of this app's saved files, so its own older versions can be told from other apps'. */
    cachePrefix: string;
    /** The name of the place where files are kept. Change it to throw away everything saved before. */
    cacheName: string;
    /** The folder, inside the app's address, that holds the built files. Their names carry a hash. */
    assetsFolder: string;
    /** Files that rarely change. They are shown from the saved copy while a fresh one is fetched. */
    staticFiles: readonly string[];
    /** Folders of such files, such as the icons. */
    staticFolders: readonly string[];
    /** The worker's own file. It is never kept, or a new worker could not be found. */
    scriptFile: string;
  };
};

export const clientConfig = {
  camera: { facingMode: "environment", idealWidth: 1920, idealHeight: 1080 },
  image: { jpegQuality: 0.8 },
  storage: { dbName: "where-did-i-put-it" },
  sync: {
    sendTimeoutMs: 30_000,
    pairTimeoutMs: 15_000,
    connectionKey: "connection",
    lastServerKey: "lastServer",
    linkFields: { server: "server", code: "code" },
  },
  ui: {
    toastMs: 3000,
    placesInRow: 4,
    othersInRow: 4,
    compactTitleAfter: 64,
    zoom: { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
    leave: { duration: 260, easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
    sunk: "translateY(22%)",
  },
  install: {
    dismissedKey: "installHintDismissedAt",
    reshowAfterMs: 14 * 24 * 60 * 60 * 1000,
    inAppMarkers: [
      "KAKAOTALK",
      "Instagram",
      "FBAN",
      "FBAV",
      "NAVER(",
      "Line/",
      "DaumApps",
    ],
    touchPointsOfTouchScreen: 1,
    desktopMarkers: ["Macintosh", "Windows", "X11", "CrOS", "Linux"],
    notSafariMarkers: [
      "Chrome",
      "Chromium",
      "CriOS",
      "Edg",
      "OPR",
      "Firefox",
      "FxiOS",
    ],
    dockMinSafariVersion: 17,
    dockMinMacOs: "Sonoma 14",
  },
  version: { betaWord: "beta", maxLength: 40 },
  onboarding: { doneKey: "onboardedAt" },
  look: {
    castRemoval: 0.6,
    darkest: 0.01,
    lightest: 0.985,
    minSpread: 40,
    gamma: 0.82,
    saturation: 0.76,
    black: 18,
    white: 246,
    warmth: [3, 1, -2],
    luma: [0.3, 0.59, 0.11],
    showEdge: 720,
  },
  share: {
    maxTextLength: 120,
    publicUrl: "https://where-did-i-put-it.pages.dev/",
    unshareableHostSuffixes: [".ts.net", ".local", ".internal", ".lan"],
    privateIpv4Ranges: [
      { first: 10, secondFrom: 0, secondTo: 255 },
      { first: 172, secondFrom: 16, secondTo: 31 },
      { first: 192, secondFrom: 168, secondTo: 168 },
      { first: 169, secondFrom: 254, secondTo: 254 },
      { first: 100, secondFrom: 64, secondTo: 127 },
    ],
  },
  backupReminder: {
    lastBackupKey: "lastBackupAt",
    staleAfterMs: 7 * 24 * 60 * 60 * 1000,
  },
  backup: {
    fileNamePrefix: "where-did-i-put-it-backup",
    fileExtension: ".json",
    mime: "application/json",
    maxFileBytes: 200 * 1024 * 1024,
  },
  serviceWorker: {
    cachePrefix: "where-did-i-put-it-",
    cacheName: "where-did-i-put-it-v1",
    assetsFolder: "assets/",
    staticFiles: ["manifest.webmanifest"],
    staticFolders: ["icons/"],
    scriptFile: "sw.js",
  },
} as const satisfies ClientConfig;

export type CameraConfig = ClientConfig["camera"];
export type ImageConfig = ClientConfig["image"];

export type ServiceWorkerConfig = ClientConfig["serviceWorker"];
