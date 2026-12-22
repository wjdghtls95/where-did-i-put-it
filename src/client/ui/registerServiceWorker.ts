/** The part of the browser's `navigator` that registers a worker, so a test can stand in for it. */
export type WorkerHost = {
  serviceWorker?: {
    register: (
      url: string,
      options?: { updateViaCache?: "imports" | "all" | "none" },
    ) => Promise<unknown>;
  };
};

export type RegisterOptions = {
  navigator: WorkerHost;
  /** False while developing: a worker keeps old files and would hide the changes being made. */
  enabled: boolean;
  /** Where the worker's file is, relative to the page. */
  scriptUrl: string;
};

export type RegisterResult =
  | "registered"
  | "disabled"
  | "unsupported"
  | "failed";

/**
 * Starts the service worker, which lets the app open without internet.
 *
 * Every outcome is reported as a value, never thrown: the app works the same without a worker,
 * so a worker that cannot start must not stop anything else.
 */
export async function registerServiceWorker(
  options: RegisterOptions,
): Promise<RegisterResult> {
  if (!options.enabled) {
    return "disabled";
  }

  const host = options.navigator.serviceWorker;

  // Browsers only offer workers on https pages (and on localhost).
  if (!host) {
    return "unsupported";
  }

  try {
    // "none": always ask the server for the worker file itself, so a new version is found at once.
    await host.register(options.scriptUrl, { updateViaCache: "none" });

    return "registered";
  } catch {
    return "failed";
  }
}
