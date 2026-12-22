import { describe, expect, test } from "vitest";
import { registerServiceWorker } from "../../../src/client/ui/registerServiceWorker";

const SCRIPT = "./sw.js";

/** A browser that can register a worker, and remembers what it was asked. */
function browser(outcome: "works" | "rejects" = "works") {
  const calls: { url: string; options?: unknown }[] = [];

  return {
    calls,
    navigator: {
      serviceWorker: {
        async register(url: string, options?: unknown) {
          calls.push({ url, options });

          if (outcome === "rejects") {
            throw new Error("not allowed");
          }

          return {};
        },
      },
    },
  };
}

describe("registerServiceWorker", () => {
  test("registers the worker when it is allowed and the browser can", async () => {
    const b = browser();

    const result = await registerServiceWorker({
      navigator: b.navigator,
      enabled: true,
      scriptUrl: SCRIPT,
    });

    expect(result).toBe("registered");
    expect(b.calls).toHaveLength(1);
    expect(b.calls[0]?.url).toBe(SCRIPT);
  });

  test("asks the browser never to reuse an old copy of the worker file, so a new version is found", async () => {
    const b = browser();

    await registerServiceWorker({
      navigator: b.navigator,
      enabled: true,
      scriptUrl: SCRIPT,
    });

    expect(b.calls[0]?.options).toMatchObject({ updateViaCache: "none" });
  });

  test("does nothing while developing, because a worker would hide changes", async () => {
    const b = browser();

    const result = await registerServiceWorker({
      navigator: b.navigator,
      enabled: false,
      scriptUrl: SCRIPT,
    });

    expect(result).toBe("disabled");
    expect(b.calls).toEqual([]);
  });

  test("says so, and does not fail, when the browser has no service workers", async () => {
    const result = await registerServiceWorker({
      navigator: {},
      enabled: true,
      scriptUrl: SCRIPT,
    });

    expect(result).toBe("unsupported");
  });

  test("a refused registration is reported, not thrown, so the app keeps working without it", async () => {
    const b = browser("rejects");

    const result = await registerServiceWorker({
      navigator: b.navigator,
      enabled: true,
      scriptUrl: SCRIPT,
    });

    expect(result).toBe("failed");
  });
});
