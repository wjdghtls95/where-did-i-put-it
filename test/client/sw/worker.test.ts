import { describe, expect, test } from "vitest";
import { clientConfig } from "../../../src/client/config";
import {
  createServiceWorker,
  type WorkerScope,
} from "../../../src/client/sw/worker";

const rules = clientConfig.serviceWorker;

/** What a request gives back when the worker chose not to answer it. */
const NOT_ANSWERED = Symbol("not answered");
const SCOPE = "https://phone.example/where-did-i-put-it/";

/** The address of a file inside the app. */
const at = (path: string) => `${SCOPE}${path}`;

const PAGE = `<html><head>
  <link rel="manifest" href="./manifest.webmanifest" />
  <script type="module" src="./${rules.assetsFolder}app-1.js"></script>
  <link rel="stylesheet" href="./${rules.assetsFolder}app-1.css" />
</head></html>`;

/** What the "network" holds: an address, and what it answers (or a failure). */
type Network = Map<string, () => Response | Promise<Response>>;

/** A saved-files store that works in memory, like the browser's, keyed by address. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const behavior = { failPuts: false };

  const keyOf = (request: Request | string, ignoreSearch = false) => {
    const url = new URL(typeof request === "string" ? request : request.url);

    if (ignoreSearch) {
      url.search = "";
    }

    return url.href;
  };

  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);

    return {
      async match(
        request: Request | string,
        options?: { ignoreSearch?: boolean },
      ) {
        const wanted = keyOf(request, options?.ignoreSearch);

        for (const [key, response] of store) {
          if (keyOf(key, options?.ignoreSearch) === wanted) {
            return response.clone();
          }
        }

        return undefined;
      },
      async put(request: Request | string, response: Response) {
        if (behavior.failPuts) {
          throw new Error("the disk is full");
        }

        store.set(keyOf(request), response);
      },
    };
  };

  return {
    stores,
    behavior,
    caches: {
      open,
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    },
  };
}

/** A worker set up with a fake network and fake saved files, and handles to drive its events. */
function setup(network: Network = new Map()) {
  const { stores, behavior, caches } = fakeCaches();
  const listeners = new Map<string, (event: never) => void>();
  const calls: { url: string; init?: RequestInit }[] = [];
  let skipped = false;
  let claimed = false;
  let handedToBrowser = 0;

  const scope = {
    registration: { scope: SCOPE },
    caches,
    async fetch(input: Request | string, init?: RequestInit) {
      const url = typeof input === "string" ? input : input.url;
      calls.push({ url, ...(init === undefined ? {} : { init }) });
      const answer = network.get(url);

      if (!answer) {
        throw new TypeError("no connection");
      }

      return answer();
    },
    async skipWaiting() {
      skipped = true;
    },
    clients: {
      async claim() {
        claimed = true;
      },
    },
    addEventListener(type: string, listener: (event: never) => void) {
      listeners.set(type, listener);
    },
  } as unknown as WorkerScope;

  createServiceWorker(scope, rules);

  /** Fires a lifecycle event and waits for everything the worker asked to wait for. */
  async function lifecycle(type: "install" | "activate") {
    const waits: Promise<unknown>[] = [];

    listeners.get(type)?.({
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    } as never);
    await Promise.all(waits);
  }

  /** Fires a fetch event and gives back what the worker answered, or `undefined` if it did not. */
  async function request(
    path: string,
    options: { method?: string; mode?: string; url?: string } = {},
  ) {
    const req = new Request(options.url ?? at(path), {
      method: options.method ?? "GET",
      ...(options.mode === "navigate" ? {} : {}),
    });
    // `mode` cannot be set to "navigate" in a script, so the event carries it separately.
    Object.defineProperty(req, "mode", { value: options.mode ?? "cors" });

    let answer: Promise<Response> | Response | undefined;
    const background: Promise<unknown>[] = [];

    listeners.get("fetch")?.({
      request: req,
      respondWith: (r: Promise<Response> | Response) => {
        answer = r;
      },
      waitUntil: (p: Promise<unknown>) => {
        handedToBrowser += 1;
        background.push(p);
      },
    } as never);

    const response = answer === undefined ? NOT_ANSWERED : await answer;
    await Promise.all(background);

    return response;
  }

  /** Like `request`, for a request the worker must answer. Fails if it did not. */
  async function answered(
    path: string,
    options: { method?: string; mode?: string; url?: string } = {},
  ): Promise<Response> {
    const response = await request(path, options);

    if (response === NOT_ANSWERED) {
      throw new Error(`the worker did not answer ${path}`);
    }

    return response;
  }

  return {
    network,
    stores,
    calls,
    answered,
    lifecycle,
    request,
    failSaving: () => {
      behavior.failPuts = true;
    },
    handedToBrowser: () => handedToBrowser,
    wasSkipped: () => skipped,
    wasClaimed: () => claimed,
  };
}

const ok =
  (body = "x") =>
  () =>
    new Response(body, { status: 200 });

/** A network that serves the page and everything it lists. */
function onlineNetwork(): Network {
  return new Map<string, () => Response>([
    [SCOPE, ok(PAGE)],
    [at("manifest.webmanifest"), ok("{}")],
    [at(`${rules.assetsFolder}app-1.js`), ok("js")],
    [at(`${rules.assetsFolder}app-1.css`), ok("css")],
  ]);
}

describe("install", () => {
  test("saves the page and every file it needs, so the app can open with no connection", async () => {
    const w = setup(onlineNetwork());

    await w.lifecycle("install");

    const saved = [...(w.stores.get(rules.cacheName)?.keys() ?? [])].sort();
    expect(saved).toEqual(
      [
        SCOPE,
        at("manifest.webmanifest"),
        at(`${rules.assetsFolder}app-1.js`),
        at(`${rules.assetsFolder}app-1.css`),
      ].sort(),
    );
  });

  test("fetches fresh copies, not the ones the browser may already hold", async () => {
    const w = setup(onlineNetwork());

    await w.lifecycle("install");

    expect(w.calls.length).toBeGreaterThan(0);
    for (const call of w.calls) {
      expect(call.init?.cache).toBe("reload");
    }
  });

  test("takes over at once instead of waiting for every old page to close", async () => {
    const w = setup(onlineNetwork());

    await w.lifecycle("install");

    expect(w.wasSkipped()).toBe(true);
  });

  test("fails to install when the page cannot be fetched, so a half-working worker is never used", async () => {
    const w = setup(new Map());

    await expect(w.lifecycle("install")).rejects.toThrow();
    expect(w.wasSkipped()).toBe(false);
  });

  test("fails to install when one of the files is missing", async () => {
    const network = onlineNetwork();
    network.set(
      at(`${rules.assetsFolder}app-1.js`),
      () => new Response("", { status: 404 }),
    );
    const w = setup(network);

    await expect(w.lifecycle("install")).rejects.toThrow();
  });

  test("fails to install when the page answers with an error page", async () => {
    const network = onlineNetwork();
    network.set(SCOPE, () => new Response("oops", { status: 500 }));
    const w = setup(network);

    await expect(w.lifecycle("install")).rejects.toThrow();
  });
});

describe("activate", () => {
  test("throws away the saved files of an older version of this app, and only of this app", async () => {
    const w = setup(onlineNetwork());
    w.stores.set(`${rules.cachePrefix}old`, new Map());
    w.stores.set(rules.cacheName, new Map());
    // Another app on the same site (such as a blog) keeps its own files; they are not ours to remove.
    w.stores.set("blog-cache-v9", new Map());

    await w.lifecycle("activate");

    expect([...w.stores.keys()].sort()).toEqual(
      [rules.cacheName, "blog-cache-v9"].sort(),
    );
  });

  test("starts serving the pages that are already open", async () => {
    const w = setup(onlineNetwork());

    await w.lifecycle("activate");

    expect(w.wasClaimed()).toBe(true);
  });
});

describe("opening the app (network first)", () => {
  test("uses the network when there is one, and keeps a copy for later", async () => {
    const network = onlineNetwork();
    const w = setup(network);

    const response = await w.answered("", { mode: "navigate" });

    expect(await response?.text()).toBe(PAGE);
    expect(w.stores.get(rules.cacheName)?.has(SCOPE)).toBe(true);
  });

  test("a newer page replaces the saved one", async () => {
    const network = onlineNetwork();
    const w = setup(network);

    await w.request("", { mode: "navigate" });
    network.set(SCOPE, ok("new page"));
    await w.request("", { mode: "navigate" });

    const saved = await w.stores.get(rules.cacheName)?.get(SCOPE)?.text();
    expect(saved).toBe("new page");
  });

  test("with no connection it shows the saved page", async () => {
    const w = setup(onlineNetwork());
    await w.lifecycle("install");
    w.network.clear();

    const response = await w.answered("", { mode: "navigate" });

    expect(await response?.text()).toBe(PAGE);
  });

  test("with no connection, a page address with a query still shows the saved page", async () => {
    const w = setup(onlineNetwork());
    await w.lifecycle("install");
    w.network.clear();

    const response = await w.answered("?from=home-screen", {
      mode: "navigate",
    });

    expect(await response?.text()).toBe(PAGE);
  });

  test("with no connection, a deeper address inside the app still opens the saved page", async () => {
    const w = setup(onlineNetwork());
    await w.lifecycle("install");
    w.network.clear();

    const response = await w.answered("index.html", { mode: "navigate" });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(PAGE);
  });

  test("with no connection and nothing saved, it fails like a normal page would", async () => {
    const w = setup(new Map());

    const response = await w.answered("", { mode: "navigate" });

    expect(response?.type).toBe("error");
  });

  test("an error from the server is passed on, and is not saved over the good copy", async () => {
    const network = onlineNetwork();
    const w = setup(network);
    await w.lifecycle("install");
    network.set(SCOPE, () => new Response("server broke", { status: 500 }));

    const response = await w.answered("", { mode: "navigate" });

    expect(response?.status).toBe(500);
    const saved = await w.stores.get(rules.cacheName)?.get(SCOPE)?.text();
    expect(saved).toBe(PAGE);
  });
});

describe("built files (saved copy first)", () => {
  const asset = `${rules.assetsFolder}app-1.js`;

  test("comes from the saved copy without asking the network", async () => {
    const w = setup(onlineNetwork());
    await w.lifecycle("install");
    const before = w.calls.length;

    const response = await w.answered(asset);

    expect(await response?.text()).toBe("js");
    expect(w.calls.length).toBe(before);
  });

  test("when there is no saved copy it is fetched and saved", async () => {
    const w = setup(onlineNetwork());

    const response = await w.answered(asset);

    expect(await response?.text()).toBe("js");
    expect(w.stores.get(rules.cacheName)?.has(at(asset))).toBe(true);
  });

  test("a failed fetch with nothing saved is a failure, not an invented answer", async () => {
    const w = setup(new Map());

    await expect(w.request(asset)).rejects.toThrow();
  });

  test("when saving fails (for example a full disk), the file is still given to the page", async () => {
    const w = setup(onlineNetwork());
    w.failSaving();

    const response = await w.answered(asset);

    expect(await response.text()).toBe("js");
  });

  test("an answer that is not a plain success is not saved", async () => {
    const network = new Map<string, () => Response>([
      [at(asset), () => new Response("missing", { status: 404 })],
    ]);
    const w = setup(network);

    const response = await w.answered(asset);

    expect(response?.status).toBe(404);
    expect(w.stores.get(rules.cacheName)?.has(at(asset)) ?? false).toBe(false);
  });
});

describe("icons and the manifest (saved copy, refreshed in the background)", () => {
  const file = rules.staticFiles[0] ?? "";

  test("shows the saved copy at once and refreshes it afterwards", async () => {
    const network = onlineNetwork();
    const w = setup(network);
    await w.lifecycle("install");
    network.set(at(file), ok("newer"));

    const response = await w.answered(file);

    expect(await response?.text()).toBe("{}");
    const refreshed = await w.stores
      .get(rules.cacheName)
      ?.get(at(file))
      ?.text();
    expect(refreshed).toBe("newer");
  });

  test("with nothing saved it asks the network", async () => {
    const w = setup(onlineNetwork());

    const response = await w.answered(file);

    expect(await response?.text()).toBe("{}");
  });

  test("the refresh is handed to the browser to finish, so it is not cut off when the answer is sent", async () => {
    const network = onlineNetwork();
    const w = setup(network);
    await w.lifecycle("install");

    await w.request(file);

    expect(w.handedToBrowser()).toBeGreaterThan(0);
  });

  test("a saved copy is still shown when the refresh fails", async () => {
    const w = setup(onlineNetwork());
    await w.lifecycle("install");
    w.network.clear();

    const response = await w.answered(file);

    expect(await response?.text()).toBe("{}");
  });
});

describe("what the worker leaves alone", () => {
  test("it does not answer writes, other sites, or its own file", async () => {
    const w = setup(onlineNetwork());

    expect(await w.request("records/r-1", { method: "PUT" })).toBe(
      NOT_ANSWERED,
    );
    expect(
      await w.request("", { url: "https://my-mac.example.ts.net:8443/ping" }),
    ).toBe(NOT_ANSWERED);
    expect(await w.request(rules.scriptFile)).toBe(NOT_ANSWERED);
  });

  test("it never saves an answer from a server", async () => {
    const network = onlineNetwork();
    network.set(at("ping"), ok("pong"));
    const w = setup(network);

    await w.request("ping");

    expect(w.stores.get(rules.cacheName)?.has(at("ping")) ?? false).toBe(false);
  });
});
