import type { ServiceWorkerConfig } from "../config";

/**
 * How the worker answers a request:
 * - `network-first`: ask the network, and use the saved copy only when there is no connection.
 *   For the page itself, so a new version shows up as soon as there is one.
 * - `cache-first`: use the saved copy, and ask the network only when there is none.
 *   For built files, whose names change whenever their content does.
 * - `stale-while-revalidate`: use the saved copy at once, and refresh it in the background.
 *   For files that rarely change.
 * - `network-only`: the worker does not touch the request.
 */
export type Strategy =
  | "network-first"
  | "cache-first"
  | "stale-while-revalidate"
  | "network-only";

/** The parts of a request that decide how it is handled. */
export type RequestInfo = { url: string; method: string; mode: string };

const GET = "GET";
const NAVIGATE = "navigate";

/**
 * Where a request's file is inside the app, as a path without the app's own folder.
 * Gives nothing for another site, another app on the same site, or an address that is not valid.
 */
function pathInApp(url: string, scope: string): string | undefined {
  try {
    const wanted = new URL(url);
    const app = new URL(scope);

    if (wanted.origin !== app.origin) {
      return undefined;
    }

    if (!wanted.pathname.startsWith(app.pathname)) {
      return undefined;
    }

    return wanted.pathname.slice(app.pathname.length);
  } catch {
    return undefined;
  }
}

/** Decides how to answer a request. Only plain reads of this app's own files are ever kept. */
export function strategyFor(
  request: RequestInfo,
  scope: string,
  rules: ServiceWorkerConfig,
): Strategy {
  // Anything that changes something on a server must always go to the server.
  if (request.method !== GET) {
    return "network-only";
  }

  const path = pathInApp(request.url, scope);

  if (path === undefined) {
    return "network-only";
  }

  // The page itself: opening the app, or reloading it.
  if (request.mode === NAVIGATE) {
    return "network-first";
  }

  if (path === rules.scriptFile) {
    return "network-only";
  }

  if (path.startsWith(rules.assetsFolder)) {
    return "cache-first";
  }

  const isStaticFile = rules.staticFiles.includes(path);
  const isInStaticFolder = rules.staticFolders.some((folder) =>
    path.startsWith(folder),
  );

  if (isStaticFile || isInStaticFolder) {
    return "stale-while-revalidate";
  }

  return "network-only";
}
