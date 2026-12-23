import { describe, expect, test, vi } from "vitest";
import {
  parsePairingLink,
  takeLinkFromAddress,
} from "../../../src/client/sync/pairingLink";

const SERVER = "https://my-mac.example.ts.net:8443";
const CODE = "0123456789abcdef0123456789abcdef";

describe("parsePairingLink", () => {
  test("reads the whole link the server prints", () => {
    const link = `https://phone.example.ts.net:9443/#server=${encodeURIComponent(SERVER)}&code=${CODE}`;

    expect(parsePairingLink(link)).toEqual({
      ok: true,
      value: { server: SERVER, code: CODE },
    });
  });

  test("reads just the part after the #, with or without the #", () => {
    const part = `server=${encodeURIComponent(SERVER)}&code=${CODE}`;

    expect(parsePairingLink(`#${part}`).ok).toBe(true);
    expect(parsePairingLink(part).ok).toBe(true);
  });

  test("ignores spaces and line breaks around what was pasted", () => {
    const link = `  \n#server=${encodeURIComponent(SERVER)}&code=${CODE}\n `;

    expect(parsePairingLink(link).ok).toBe(true);
  });

  test("returns the server without a path or a trailing slash", () => {
    const link = `#server=${encodeURIComponent(`${SERVER}/`)}&code=${CODE}`;

    expect(parsePairingLink(link)).toEqual({
      ok: true,
      value: { server: SERVER, code: CODE },
    });
  });

  test.each([
    ["empty text", ""],
    ["only spaces", "   "],
    ["ordinary text", "hello"],
    ["a link with nothing after it", "https://phone.example.ts.net/"],
    ["a link with an empty fragment", "https://phone.example.ts.net/#"],
    ["unrelated fragment", "https://phone.example.ts.net/#section"],
  ])("%s is not a pairing link", (_label, text) => {
    expect(parsePairingLink(text)).toEqual({
      ok: false,
      error: "NOT_A_LINK",
    });
  });

  test("the same field twice is refused, so a trick link cannot hide a second server", () => {
    const other = encodeURIComponent("https://evil.example.com");
    const link = `#server=${encodeURIComponent(SERVER)}&server=${other}&code=${CODE}`;

    expect(parsePairingLink(link)).toEqual({ ok: false, error: "NOT_A_LINK" });
  });

  test("the code twice is refused too, whichever comes first", () => {
    const other = "f".repeat(CODE.length);
    const link = `#server=${encodeURIComponent(SERVER)}&code=${CODE}&code=${other}`;

    expect(parsePairingLink(link)).toEqual({ ok: false, error: "NOT_A_LINK" });
  });

  test("a missing server is refused as an invalid server", () => {
    expect(parsePairingLink(`#code=${CODE}`)).toEqual({
      ok: false,
      error: "INVALID_SERVER",
    });
  });

  test.each([
    ["plain http to another computer", "http://my-mac.example.ts.net:8443"],
    ["not an address", "my-mac"],
    ["an address with a password", "https://user:pw@my-mac.example.ts.net"],
    ["another scheme", "ftp://my-mac.example.ts.net"],
  ])("a server that is %s is refused", (_label, server) => {
    expect(
      parsePairingLink(`#server=${encodeURIComponent(server)}&code=${CODE}`),
    ).toEqual({ ok: false, error: "INVALID_SERVER" });
  });

  test.each([
    ["missing", ""],
    ["too short", "abc"],
    ["too long", `${CODE}0`],
    ["capital letters", CODE.toUpperCase()],
    ["not hex", "z".repeat(CODE.length)],
  ])("a code that is %s is refused", (_label, code) => {
    const part = code === "" ? "" : `&code=${code}`;

    expect(
      parsePairingLink(`#server=${encodeURIComponent(SERVER)}${part}`),
    ).toEqual({ ok: false, error: "INVALID_CODE" });
  });
});

describe("takeLinkFromAddress", () => {
  /** A stand-in for the page address and its history, so no browser is needed. */
  function fakeWindow(hash: string) {
    const replaceState = vi.fn();

    return {
      replaceState,
      win: {
        location: { hash, pathname: "/app/", search: "?a=1" },
        history: { replaceState },
      },
    };
  }

  test("returns what is after the # and removes it from the address", () => {
    const { win, replaceState } = fakeWindow(`#server=x&code=${CODE}`);

    const taken = takeLinkFromAddress(win);

    expect(taken).toBe(`#server=x&code=${CODE}`);
    // The code must not stay in the address bar or the history.
    expect(replaceState).toHaveBeenCalledWith(null, "", "/app/?a=1");
  });

  test("leaves the address alone when there is nothing after the #", () => {
    const { win, replaceState } = fakeWindow("");

    expect(takeLinkFromAddress(win)).toBeUndefined();
    expect(replaceState).not.toHaveBeenCalled();
  });

  test("leaves an address alone when the fragment is not a pairing link", () => {
    const { win, replaceState } = fakeWindow("#section");

    expect(takeLinkFromAddress(win)).toBeUndefined();
    expect(replaceState).not.toHaveBeenCalled();
  });

  test("removes a half-made link too, so a wrong code does not stay in the address", () => {
    const { win, replaceState } = fakeWindow("#code=abc");

    expect(takeLinkFromAddress(win)).toBe("#code=abc");
    expect(replaceState).toHaveBeenCalledTimes(1);
  });
});
