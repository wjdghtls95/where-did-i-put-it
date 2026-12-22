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
  };
  ui: {
    /** How many recently used places are offered as quick choices when putting an item. */
    recentPlaceCount: number;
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
  sync: { sendTimeoutMs: 30_000 },
  ui: { recentPlaceCount: 6 },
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
