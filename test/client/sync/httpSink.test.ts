import { describe, expect, test } from "vitest";
import {
  createHttpSink,
  parseServerUrl,
} from "../../../src/client/sync/httpSink";
import { sha256Hex } from "../../../src/client/sync/sha256";
import { sharedConfig } from "../../../src/shared/config";
import type { Photo } from "../../../src/shared/domain/photos";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

const { headers: h, photoMime } = sharedConfig.sync;
const TOKEN = "t".repeat(64);
const BASE = "https://my-mac.example.ts.net:8443";

const photo: Photo = {
  id: "ph-1",
  mime: photoMime,
  width: 640,
  height: 480,
  bytes: 3,
  data: new Uint8Array([0xff, 0xd8, 0xff]).buffer,
  createdAt: 1000,
};
const place: Place = { id: "p-1", name: "서랍", createdAt: 1, updatedAt: 2 };
const record: ItemRecord = {
  id: "r-1",
  name: "여권",
  placeId: "p-1",
  createdAt: 1,
  updatedAt: 2,
};

type Call = { url: string; init: RequestInit };

/** A fetch that records what it was asked and answers as told. */
function fakeFetch(
  answer: (call: Call) => Response | Promise<Response> = () =>
    json(201, { status: "created" }),
) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const call = { url, init };
    calls.push(call);
    return answer(call);
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const make = (fetch: typeof globalThis.fetch, extra = {}) =>
  createHttpSink({
    baseUrl: BASE,
    token: TOKEN,
    fetch,
    sha256: async () => "a".repeat(64),
    ...extra,
  });

describe("what is sent", () => {
  test("a photo goes to /photos/<id> with its facts in headers and the bytes as the body", async () => {
    const { fetch, calls } = fakeFetch();
    await make(fetch).putPhoto(photo);
    const [call] = calls;
    expect(call?.url).toBe(`${BASE}/photos/ph-1`);
    expect(call?.init.method).toBe("PUT");
    const headers = call?.init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers[h.contentType]).toBe(photoMime);
    expect(headers[h.sha256]).toBe("a".repeat(64));
    expect(headers[h.width]).toBe("640");
    expect(headers[h.height]).toBe("480");
    expect(headers[h.createdAt]).toBe("1000");
    expect(call?.init.body).toBe(photo.data);
  });

  test("a place and a record go as JSON to their own addresses", async () => {
    const { fetch, calls } = fakeFetch();
    const sink = make(fetch);
    await sink.putPlace(place);
    await sink.putRecord(record);
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/places/p-1`,
      `${BASE}/records/r-1`,
    ]);
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(place);
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual(record);
    const headers = calls[1]?.init.headers as Record<string, string>;
    expect(headers[h.contentType]).toBe("application/json");
  });

  test("the token is only in the header, never in the address", async () => {
    const { fetch, calls } = fakeFetch();
    await make(fetch).putRecord(record);
    expect(calls[0]?.url).not.toContain(TOKEN);
  });

  test("a trailing slash on the server address does not double", async () => {
    const { fetch, calls } = fakeFetch();
    await make(fetch, { baseUrl: `${BASE}/` }).putRecord(record);
    expect(calls[0]?.url).toBe(`${BASE}/records/r-1`);
  });

  test("it says it is configured", () => {
    expect(make(fakeFetch().fetch).isConfigured()).toBe(true);
  });
});

describe("what the answer means", () => {
  const sendRecord = async (response: () => Response | Promise<Response>) =>
    make(fakeFetch(response).fetch).putRecord(record);

  test("201 and 200 are successes carrying what the server did", async () => {
    expect(await sendRecord(() => json(201, { status: "created" }))).toEqual({
      ok: true,
      outcome: "created",
    });
    for (const outcome of ["updated", "already-had", "stale"] as const) {
      expect(await sendRecord(() => json(200, { status: outcome }))).toEqual({
        ok: true,
        outcome,
      });
    }
  });

  test("a success whose body is not understood is retried later, not trusted", async () => {
    const bad = [
      new Response("not json", { status: 200 }),
      json(200, { status: "weird" }),
      json(200, {}),
      json(200, null),
    ];
    for (const response of bad) {
      expect(await sendRecord(() => response)).toEqual({
        ok: false,
        failure: { kind: "retry", code: "BAD_RESPONSE" },
      });
    }
  });

  test("401 means the phone must be paired again", async () => {
    expect(
      await sendRecord(() =>
        json(401, { error: "UNAUTHORIZED", requestId: "x" }),
      ),
    ).toEqual({ ok: false, failure: { kind: "unauthorized" } });
  });

  test("400 and 413 are refusals for good, with the server's code", async () => {
    expect(await sendRecord(() => json(400, { error: "NAME_EMPTY" }))).toEqual({
      ok: false,
      failure: { kind: "rejected", code: "NAME_EMPTY" },
    });
    expect(await sendRecord(() => json(413, { error: "TOO_BIG" }))).toEqual({
      ok: false,
      failure: { kind: "rejected", code: "TOO_BIG" },
    });
  });

  test("a refusal without a readable code still blocks, with the status as its code", async () => {
    expect(
      await sendRecord(() => new Response("oops", { status: 400 })),
    ).toEqual({
      ok: false,
      failure: { kind: "rejected", code: "HTTP_400" },
    });
  });

  test("409 for a missing place or photo is waited on, other 409s are refusals", async () => {
    expect(
      await sendRecord(() => json(409, { error: "MISSING_REFERENCE" })),
    ).toEqual({
      ok: false,
      failure: { kind: "retry", code: "MISSING_REFERENCE" },
    });
    expect(
      await sendRecord(() => json(409, { error: "PHOTO_CONFLICT" })),
    ).toEqual({
      ok: false,
      failure: { kind: "rejected", code: "PHOTO_CONFLICT" },
    });
  });

  test("404, 405, 415 and server errors mean this is not the right server: stop, do not block items", async () => {
    for (const status of [404, 405, 415, 500, 502, 503]) {
      expect(await sendRecord(() => json(status, { error: "X" }))).toEqual({
        ok: false,
        failure: { kind: "offline" },
      });
    }
  });

  test("a failed connection is offline", async () => {
    const result = await make((async () => {
      throw new TypeError("Load failed");
    }) as unknown as typeof globalThis.fetch).putRecord(record);
    expect(result).toEqual({ ok: false, failure: { kind: "offline" } });
  });

  test("a request that takes longer than allowed is cut and counts as offline", async () => {
    const waiting = (async (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      })) as unknown as typeof globalThis.fetch;
    const result = await make(waiting, { timeoutMs: 20 }).putRecord(record);
    expect(result).toEqual({ ok: false, failure: { kind: "offline" } });
  });

  test("an unexpected status such as 302 is not treated as success", async () => {
    expect(await sendRecord(() => new Response(null, { status: 302 }))).toEqual(
      { ok: false, failure: { kind: "offline" } },
    );
  });
});

describe("parseServerUrl", () => {
  test("accepts an https address and drops a trailing slash and anything after the origin", () => {
    expect(parseServerUrl("https://my-mac.example.ts.net:8443/")).toEqual({
      ok: true,
      value: "https://my-mac.example.ts.net:8443",
    });
    expect(parseServerUrl("https://a.example.ts.net")).toEqual({
      ok: true,
      value: "https://a.example.ts.net",
    });
  });

  test("accepts plain http only for this very computer", () => {
    expect(parseServerUrl("http://localhost:8451").ok).toBe(true);
    expect(parseServerUrl("http://127.0.0.1:8451").ok).toBe(true);
    for (const bad of [
      "http://192.168.0.5:8451",
      "http://my-mac.example.ts.net",
    ]) {
      expect(parseServerUrl(bad)).toEqual({ ok: false, error: "INVALID_URL" });
    }
  });

  test("refuses text that is not an address, other schemes, and addresses with credentials", () => {
    for (const bad of [
      "",
      "my-mac.example.ts.net",
      "ftp://x.example.ts.net",
      "javascript:alert(1)",
      "https://user:pass@x.example.ts.net",
      "https://",
      " ",
    ]) {
      expect(parseServerUrl(bad), bad).toEqual({
        ok: false,
        error: "INVALID_URL",
      });
    }
  });
});

describe("sha256Hex", () => {
  test("matches the known value for 'abc'", async () => {
    const bytes = new TextEncoder().encode("abc").buffer as ArrayBuffer;
    expect(await sha256Hex(bytes, crypto.subtle)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  test("an empty input has the known empty value, and the result is 64 lowercase hex digits", async () => {
    const digest = await sha256Hex(new ArrayBuffer(0), crypto.subtle);
    expect(digest).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });
});
