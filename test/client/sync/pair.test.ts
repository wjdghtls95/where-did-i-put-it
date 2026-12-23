import { describe, expect, test, vi } from "vitest";
import { pairWithServer } from "../../../src/client/sync/pair";

const link = {
  server: "https://my-mac.example.ts.net:8443",
  code: "0123456789abcdef0123456789abcdef",
};

const TOKEN = "f".repeat(64);

const answer = (status: number, body: unknown) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
  });

const good = () =>
  answer(201, { token: TOKEN, deviceId: "d-1", apiVersion: 1 });

describe("pairWithServer", () => {
  test("trades the code for a connection", async () => {
    const fetch = vi.fn(async () => good());

    const result = await pairWithServer({ fetch }, link, "아이폰");

    expect(result).toEqual({
      ok: true,
      value: { server: link.server, token: TOKEN, deviceId: "d-1" },
    });
  });

  test("posts the code and the device name as JSON to /pair of that server, without the token header", async () => {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => good());

    await pairWithServer({ fetch }, link, "아이폰");

    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${link.server}/pair`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      code: link.code,
      name: "아이폰",
    });
    expect(new Headers(init?.headers).get("content-type")).toBe(
      "application/json",
    );
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
  });

  test("does not follow a redirect and sends no cookies", async () => {
    const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => good());

    await pairWithServer({ fetch }, link, "아이폰");

    const init = fetch.mock.calls[0]?.[1];
    expect(init?.redirect).toBe("error");
    expect(init?.credentials).toBe("omit");
  });

  test("a plain 200 with a good body is accepted too", async () => {
    const fetch = async () =>
      answer(200, { token: TOKEN, deviceId: "d-1", apiVersion: 1 });

    expect((await pairWithServer({ fetch }, link, "x")).ok).toBe(true);
  });

  test.each([202, 301, 404, 418])(
    "a status of %i is not a pairing, even with a good-looking body",
    async (status) => {
      const fetch = async () =>
        answer(status, { token: TOKEN, deviceId: "d-1", apiVersion: 1 });

      expect(await pairWithServer({ fetch }, link, "x")).toEqual({
        ok: false,
        error: "BAD_ANSWER",
      });
    },
  );

  test("a server of another API version is reported on its own, and nothing is connected", async () => {
    const fetch = async () =>
      answer(201, { token: TOKEN, deviceId: "d-1", apiVersion: 2 });

    expect(await pairWithServer({ fetch }, link, "x")).toEqual({
      ok: false,
      error: "VERSION_MISMATCH",
    });
  });

  test("an older server (version 0) is told apart in the same way", async () => {
    const fetch = async () =>
      answer(201, { token: TOKEN, deviceId: "d-1", apiVersion: 0 });

    expect(await pairWithServer({ fetch }, link, "x")).toEqual({
      ok: false,
      error: "VERSION_MISMATCH",
    });
  });

  test.each([
    ["missing", {}],
    ["text", { apiVersion: "1" }],
    ["null", { apiVersion: null }],
  ])("an API version that is %s is a bad answer", async (_label, extra) => {
    const fetch = async () =>
      answer(201, { token: TOKEN, deviceId: "d-1", ...extra });

    expect(await pairWithServer({ fetch }, link, "x")).toEqual({
      ok: false,
      error: "BAD_ANSWER",
    });
  });

  test("a wrong or used code is reported as rejected", async () => {
    const fetch = async () => answer(401, { error: "INVALID_CODE" });

    expect(await pairWithServer({ fetch }, link, "x")).toEqual({
      ok: false,
      error: "CODE_REJECTED",
    });
  });

  test("too many wrong tries is reported on its own", async () => {
    const fetch = async () => answer(429, { error: "RATE_LIMITED" });

    expect(await pairWithServer({ fetch }, link, "x")).toEqual({
      ok: false,
      error: "TOO_MANY_TRIES",
    });
  });

  test.each([500, 502, 503])(
    "a server error %i is reported as unreachable",
    async (status) => {
      const fetch = async () => answer(status, "oops");

      expect(await pairWithServer({ fetch }, link, "x")).toEqual({
        ok: false,
        error: "UNREACHABLE",
      });
    },
  );

  test("a network failure or a timeout is reported as unreachable", async () => {
    const fetch = async () => {
      throw new TypeError("Failed to fetch");
    };

    expect(await pairWithServer({ fetch }, link, "x")).toEqual({
      ok: false,
      error: "UNREACHABLE",
    });
  });

  test.each([
    ["a page that is not the server", answer(404, "not found")],
    ["an answer that is not JSON", answer(201, "<html>")],
    ["no token", answer(201, { deviceId: "d-1" })],
    ["no device id", answer(201, { token: TOKEN })],
    ["a token that is not text", answer(201, { token: 5, deviceId: "d-1" })],
    ["an empty token", answer(201, { token: "", deviceId: "d-1" })],
    [
      "a token that cannot go in a header",
      answer(201, { token: "has space", deviceId: "d-1" }),
    ],
    [
      "a device id that is not text",
      answer(201, { token: TOKEN, deviceId: 7 }),
    ],
    ["an empty device id", answer(201, { token: TOKEN, deviceId: "" })],
    ["an answer of null", answer(201, "null")],
  ])("%s is reported as a bad answer", async (_label, response) => {
    const fetch = async () => response;

    expect(await pairWithServer({ fetch }, link, "x")).toEqual({
      ok: false,
      error: "BAD_ANSWER",
    });
  });
});
