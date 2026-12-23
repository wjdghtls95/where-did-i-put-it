import { afterEach, describe, expect, test, vi } from "vitest";
import { browserFetch } from "../../../src/client/sync/browserFetch";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("browserFetch", () => {
  test("calls the browser's fetch on the browser itself, which a real browser requires", async () => {
    const calledOn: unknown[] = [];
    vi.stubGlobal("fetch", function (this: unknown) {
      calledOn.push(this);

      return Promise.resolve(new Response("ok"));
    });

    // Held as a property of another object, the way the sender and the pairing code hold it.
    const holder = { fetch: browserFetch };
    await holder.fetch("https://x.example.ts.net/ping");

    expect(calledOn).toEqual([globalThis]);
  });

  test("passes the address and the options through unchanged", async () => {
    const seen = vi.fn(
      async (_input: unknown, _init?: unknown) => new Response("ok"),
    );
    vi.stubGlobal("fetch", seen);
    const init = { method: "PUT" };

    await browserFetch("https://x.example.ts.net/a", init);

    expect(seen).toHaveBeenCalledWith("https://x.example.ts.net/a", init);
  });
});
