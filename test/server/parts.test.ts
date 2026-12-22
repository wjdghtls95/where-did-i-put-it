import { Readable } from "node:stream";
import { describe, expect, test } from "vitest";
import { readBody } from "../../src/server/body";
import { createKeyedLock } from "../../src/server/lock";
import { matchRoute } from "../../src/server/router";

/** A stand-in for a request: chunks are pushed by the test. */
const stream = (chunks: Uint8Array[], end = true) => {
  const readable = new Readable({ read() {} });
  for (const chunk of chunks) {
    readable.push(chunk);
  }
  if (end) {
    readable.push(null);
  }
  return readable;
};
const filled = (n: number) => new Uint8Array(n).fill(1);

describe("readBody", () => {
  test("joins the chunks into one body", async () => {
    const result = await readBody(stream([filled(3), filled(2)]), 10, 100);
    expect(result).toEqual({ ok: true, bytes: filled(5) });
  });

  test("an empty body is fine", async () => {
    expect(await readBody(stream([]), 10, 100)).toEqual({
      ok: true,
      bytes: new Uint8Array(),
    });
  });

  test("a body exactly at the limit is kept, one byte more is too big", async () => {
    expect((await readBody(stream([filled(10)]), 10, 100)).ok).toBe(true);
    expect(await readBody(stream([filled(11)]), 10, 100)).toEqual({
      ok: false,
      reason: "TOO_BIG",
      dropConnection: false,
    });
  });

  test("keeps reading a too-big body up to the drain limit so the answer can be delivered", async () => {
    const result = await readBody(stream([filled(50), filled(50)]), 10, 100);
    expect(result).toEqual({
      ok: false,
      reason: "TOO_BIG",
      dropConnection: false,
    });
  });

  test("a body beyond the drain limit asks for the connection to be dropped", async () => {
    const result = await readBody(
      stream([filled(60), filled(60)], false),
      10,
      100,
    );
    expect(result).toEqual({
      ok: false,
      reason: "TOO_BIG",
      dropConnection: true,
    });
  });

  test("a request that is cut off is reported as aborted", async () => {
    const readable = stream([filled(3)], false);
    const pending = readBody(readable, 10, 100);
    readable.destroy(new Error("socket hang up"));
    expect(await pending).toEqual({
      ok: false,
      reason: "ABORTED",
      dropConnection: true,
    });
  });

  test("a stream that closes without finishing is aborted too", async () => {
    const readable = stream([filled(3)], false);
    const pending = readBody(readable, 10, 100);
    readable.destroy();
    expect((await pending).ok).toBe(false);
  });
});

describe("matchRoute", () => {
  const ok = (route: string, id?: string) => ({
    kind: "match",
    route,
    ...(id === undefined ? {} : { id }),
  });

  test("finds each of the four routes", () => {
    expect(matchRoute("GET", "/ping")).toEqual(ok("ping"));
    expect(matchRoute("PUT", "/photos/ph-1")).toEqual(ok("photo", "ph-1"));
    expect(matchRoute("PUT", "/places/p-1")).toEqual(ok("place", "p-1"));
    expect(matchRoute("PUT", "/records/r-1")).toEqual(ok("record", "r-1"));
  });

  test("ignores a query string", () => {
    expect(matchRoute("GET", "/ping?x=1")).toEqual(ok("ping"));
    expect(matchRoute("PUT", "/records/r-1?x=/y")).toEqual(ok("record", "r-1"));
  });

  test("a known path with the wrong method says which methods work", () => {
    expect(matchRoute("POST", "/ping")).toEqual({
      kind: "method",
      allow: ["GET"],
    });
    expect(matchRoute("DELETE", "/records/r-1")).toEqual({
      kind: "method",
      allow: ["PUT"],
    });
    expect(matchRoute("get", "/ping")).toEqual({
      kind: "method",
      allow: ["GET"],
    });
  });

  test("anything else is not found", () => {
    for (const path of [
      "/",
      "",
      "ping",
      "/ping/",
      "//ping",
      "/photos",
      "/photos/",
      "/photos/a/b",
      "/unknown",
      "http://host/ping",
      "/PING",
      "/records/../ping",
    ]) {
      expect(matchRoute("GET", path), path).toEqual({ kind: "not-found" });
      expect(matchRoute("PUT", path), path).toEqual({ kind: "not-found" });
    }
  });

  test("pairing is a POST to /pair, and other methods are told so", () => {
    expect(matchRoute("POST", "/pair")).toEqual({
      kind: "match",
      route: "pair",
    });
    expect(matchRoute("GET", "/pair")).toEqual({
      kind: "method",
      allow: ["POST"],
    });
    expect(matchRoute("PUT", "/pair")).toEqual({
      kind: "method",
      allow: ["POST"],
    });
    expect(matchRoute("POST", "/pair/")).toEqual({ kind: "not-found" });
    expect(matchRoute("POST", "/pair/x")).toEqual({ kind: "not-found" });
  });

  test("a path that names something on every object is not a route", () => {
    for (const word of [
      "constructor",
      "__proto__",
      "toString",
      "hasOwnProperty",
    ]) {
      expect(matchRoute("PUT", `/${word}/x`), word).toEqual({
        kind: "not-found",
      });
    }
  });

  test("the id is passed on as written, so the checker can refuse a bad one", () => {
    expect(matchRoute("PUT", "/records/a%20b")).toEqual(ok("record", "a%20b"));
    expect(matchRoute("PUT", "/records/..")).toEqual(ok("record", ".."));
  });
});

describe("createKeyedLock", () => {
  const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

  test("runs jobs for the same key one after the other", async () => {
    const lock = createKeyedLock();
    const order: string[] = [];
    const job = (name: string, ms: number) =>
      lock.run("k", async () => {
        order.push(`${name} start`);
        await delay(ms);
        order.push(`${name} end`);
      });
    await Promise.all([job("a", 20), job("b", 1), job("c", 1)]);
    expect(order).toEqual([
      "a start",
      "a end",
      "b start",
      "b end",
      "c start",
      "c end",
    ]);
  });

  test("jobs for different keys run side by side", async () => {
    const lock = createKeyedLock();
    const order: string[] = [];
    await Promise.all([
      lock.run("a", async () => {
        order.push("a start");
        await delay(20);
        order.push("a end");
      }),
      lock.run("b", async () => {
        order.push("b start");
        order.push("b end");
      }),
    ]);
    expect(order).toEqual(["a start", "b start", "b end", "a end"]);
  });

  test("a job that fails does not block the next one, and its error still reaches the caller", async () => {
    const lock = createKeyedLock();
    const failed = lock.run("k", async () => {
      throw new Error("boom");
    });
    await expect(failed).rejects.toThrow("boom");
    expect(await lock.run("k", async () => "fine")).toBe("fine");
  });

  test("forgets a key when nothing is waiting, so memory does not grow", async () => {
    const lock = createKeyedLock();
    await Promise.all(
      Array.from({ length: 50 }, (_, i) => lock.run(`k${i}`, async () => i)),
    );
    await lock.run("k", async () => 1);
    expect(lock.size()).toBe(0);
  });
});
