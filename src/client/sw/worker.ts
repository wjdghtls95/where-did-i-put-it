import type { ServiceWorkerConfig } from "../config";
import { pageFiles } from "./pageFiles";
import { type Strategy, strategyFor } from "./strategy";

/** What the worker asks of its surroundings, so a test can stand in for the browser. */
export type WorkerScope = {
  registration: { scope: string };
  caches: Pick<CacheStorage, "open" | "keys" | "delete">;
  fetch: (input: Request | string, init?: RequestInit) => Promise<Response>;
  skipWaiting: () => Promise<void>;
  clients: { claim: () => Promise<void> };
  addEventListener: (
    type: "install" | "activate" | "fetch",
    listener: (event: never) => void,
  ) => void;
};

/** An event that lets the worker ask the browser to wait for some work to finish. */
type LifecycleEvent = { waitUntil: (work: Promise<unknown>) => void };

/** A request from the page, which the worker may answer. */
type FetchEvent = LifecycleEvent & {
  request: Request;
  respondWith: (answer: Promise<Response> | Response) => void;
};

/** Only a plain success is worth keeping: not an error page, not a partial answer. */
const SUCCESS = 200;
const isKeepable = (response: Response) => response.status === SUCCESS;

/**
 * Sets up the service worker: the part that lets the app open without internet.
 *
 * - On install it saves the page and every file the page needs, all or nothing.
 * - On activate it removes the saved files of older versions of this app.
 * - On every request it chooses how to answer (see `strategyFor`).
 */
export function createServiceWorker(
  scope: WorkerScope,
  rules: ServiceWorkerConfig,
): void {
  const appAddress = scope.registration.scope;

  /** Saves a copy, but never lets a failure to save (such as a full disk) break the answer. */
  async function keep(
    cache: Cache,
    request: Request | string,
    response: Response,
  ): Promise<void> {
    if (!isKeepable(response)) {
      return;
    }

    try {
      await cache.put(request, response.clone());
    } catch {
      // The app still works without the saved copy; it just cannot open offline for that file.
    }
  }

  /** Fetches a file fresh from the server, bypassing the browser's own copy, or fails. */
  async function fetchFresh(address: string): Promise<Response> {
    const response = await scope.fetch(address, { cache: "reload" });

    if (!isKeepable(response)) {
      throw new Error("FILE_NOT_AVAILABLE");
    }

    return response;
  }

  /** Saves the page and everything it needs. If any part fails, the whole install fails. */
  async function saveEverything(): Promise<void> {
    const cache = await scope.caches.open(rules.cacheName);
    const page = await fetchFresh(appAddress);
    const html = await page.clone().text();
    const files = pageFiles(html, appAddress);

    // Fetch all first, then save, so a failure leaves nothing half saved.
    const fetched = await Promise.all(
      files.map(async (address) => ({
        address,
        response: await fetchFresh(address),
      })),
    );

    await cache.put(appAddress, page);

    for (const { address, response } of fetched) {
      await cache.put(address, response);
    }
  }

  /** Removes the saved files of older versions. Other apps on the same site are left alone. */
  async function removeOldVersions(): Promise<void> {
    const names = await scope.caches.keys();

    const old = names.filter(
      (name) => name.startsWith(rules.cachePrefix) && name !== rules.cacheName,
    );

    await Promise.all(old.map((name) => scope.caches.delete(name)));
  }

  /** The page: ask the network, and fall back to the saved copy when there is no connection. */
  async function networkFirst(
    cache: Cache,
    request: Request,
  ): Promise<Response> {
    try {
      const response = await scope.fetch(request);

      await keep(cache, request, response);

      return response;
    } catch {
      // The app is one page: whatever address inside it was asked for (with or without a query,
      // as from the home screen), the saved page is the answer.
      const saved = await cache.match(appAddress);

      return saved ?? Response.error();
    }
  }

  /** Built files: the saved copy if there is one, since a file with this name never changes. */
  async function cacheFirst(cache: Cache, request: Request): Promise<Response> {
    const saved = await cache.match(request);

    if (saved) {
      return saved;
    }

    const response = await scope.fetch(request);

    await keep(cache, request, response);

    return response;
  }

  /** Rarely changing files: the saved copy now, and a fresh copy fetched for next time. */
  async function staleWhileRevalidate(
    cache: Cache,
    request: Request,
    event: LifecycleEvent,
  ): Promise<Response> {
    const saved = await cache.match(request);

    const refresh = scope.fetch(request).then(async (response) => {
      await keep(cache, request, response);

      return response;
    });

    if (saved) {
      // The refresh may fail (no connection); that is fine, the saved copy was already used.
      event.waitUntil(refresh.catch(() => undefined));

      return saved;
    }

    return refresh;
  }

  /** Picks the way of answering for a strategy. */
  async function answer(
    strategy: Exclude<Strategy, "network-only">,
    event: FetchEvent,
  ): Promise<Response> {
    const cache = await scope.caches.open(rules.cacheName);

    switch (strategy) {
      case "network-first":
        return networkFirst(cache, event.request);
      case "cache-first":
        return cacheFirst(cache, event.request);
      case "stale-while-revalidate":
        return staleWhileRevalidate(cache, event.request, event);
    }
  }

  scope.addEventListener("install", (event: LifecycleEvent) => {
    event.waitUntil(saveEverything().then(() => scope.skipWaiting()));
  });

  scope.addEventListener("activate", (event: LifecycleEvent) => {
    event.waitUntil(removeOldVersions().then(() => scope.clients.claim()));
  });

  scope.addEventListener("fetch", (event: FetchEvent) => {
    const strategy = strategyFor(event.request, appAddress, rules);

    // Not ours to answer: the browser handles it as if there were no worker.
    if (strategy === "network-only") {
      return;
    }

    event.respondWith(answer(strategy, event));
  });
}
