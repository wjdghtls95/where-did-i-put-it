import { describe, expect, test, vi } from "vitest";
import {
  appAddress,
  type ShareEnv,
  shareApp,
} from "../../../src/client/app/shareApp";

const SHARED = {
  title: "어디뒀지",
  text: "소개 글",
  url: "https://app.example.test/",
};

/** A stand-in for the browser's sharing and copying, which also checks they are called on the right object. */
function setup(parts: {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
  writeText?: (text: string) => Promise<void>;
}) {
  const calledOn: unknown[] = [];
  const navigator: ShareEnv["navigator"] = {};

  if (parts.share) {
    const share = parts.share;
    navigator.share = function (this: unknown, data: ShareData) {
      calledOn.push(this);

      return share(data);
    };
  }

  if (parts.canShare) {
    const canShare = parts.canShare;
    navigator.canShare = function (this: unknown, data: ShareData) {
      calledOn.push(this);

      return canShare(data);
    };
  }

  if (parts.writeText) {
    const writeText = parts.writeText;
    const clipboard = {
      writeText(this: unknown, text: string) {
        calledOn.push(this);

        return writeText(text);
      },
    };
    navigator.clipboard = clipboard;

    return { env: { navigator }, calledOn, clipboard };
  }

  return { env: { navigator }, calledOn, clipboard: undefined };
}

describe("appAddress", () => {
  test("is the address the app is opened at, with its folder", () => {
    expect(
      appAddress({
        origin: "https://app.example.test",
        pathname: "/where/",
        search: "",
        hash: "",
      }),
    ).toBe("https://app.example.test/where/");
  });

  test("leaves out everything after a # so a pairing link's one-time code is never passed on", () => {
    const address = appAddress({
      origin: "https://app.example.test",
      pathname: "/",
      search: "",
      hash: "#server=https%3A%2F%2Fmy-mac.example.ts.net&code=0123456789abcdef0123456789abcdef",
    });

    expect(address).toBe("https://app.example.test/");
    expect(address).not.toContain("code");
    expect(address).not.toContain("#");
  });

  test("leaves out the part after a ?, which could hold anything the visitor arrived with", () => {
    expect(
      appAddress({
        origin: "https://app.example.test",
        pathname: "/",
        search: "?utm=friend&token=secret",
        hash: "",
      }),
    ).toBe("https://app.example.test/");
  });

  test.each([
    ["a file opened from disk", "null"],
    ["an app that has no web address", "file://"],
    ["an empty origin", ""],
  ])(
    "gives nothing for %s: there is no address to pass on",
    (_label, origin) => {
      expect(
        appAddress({ origin, pathname: "/", search: "", hash: "" }),
      ).toBeUndefined();
    },
  );

  test("gives nothing for an address that is not https, except this computer for development", () => {
    expect(
      appAddress({
        origin: "http://app.example.test",
        pathname: "/",
        search: "",
        hash: "",
      }),
    ).toBeUndefined();
    expect(
      appAddress({
        origin: "http://localhost:5173",
        pathname: "/",
        search: "",
        hash: "",
      }),
    ).toBe("http://localhost:5173/");
  });

  test.each([
    ["a private tailnet name", "https://my-mac.example.ts.net:8443"],
    ["a name that only this network knows", "https://nas.local"],
    ["an internal name", "https://wiki.internal"],
    ["a Tailscale address", "https://100.64.0.1"],
  ])(
    "gives nothing for %s, which a friend could not open",
    (_label, origin) => {
      expect(
        appAddress({ origin, pathname: "/", search: "", hash: "" }),
      ).toBeUndefined();
    },
  );

  test("gives the address for an ordinary public name, port and all", () => {
    expect(
      appAddress({
        origin: "https://where.example.dev",
        pathname: "/",
        search: "",
        hash: "",
      }),
    ).toBe("https://where.example.dev/");
    expect(
      appAddress({
        origin: "https://where.example.dev:8443",
        pathname: "/app/",
        search: "",
        hash: "",
      }),
    ).toBe("https://where.example.dev:8443/app/");
  });

  test.each([
    ["10.0.0.1", false],
    ["10.255.255.255", false],
    ["11.0.0.1", true],
    ["172.15.255.255", true],
    ["172.16.0.1", false],
    ["172.31.255.255", false],
    ["172.32.0.1", true],
    ["192.167.1.1", true],
    ["192.168.0.1", false],
    ["192.169.0.1", true],
    ["169.253.1.1", true],
    ["169.254.1.1", false],
    ["100.63.255.255", true],
    ["100.64.0.1", false],
    ["100.127.255.255", false],
    ["100.128.0.1", true],
    ["8.8.8.8", true],
  ])("the address %s is passed on: %s", (host, passedOn) => {
    const result = appAddress({
      origin: `https://${host}`,
      pathname: "/",
      search: "",
      hash: "",
    });

    expect(result !== undefined).toBe(passedOn);
  });

  test.each([
    [
      "a private IPv6 address (Tailscale hands these out)",
      "https://[fd7a:115c:a1e0::1]",
    ],
    ["a public-looking IPv6 address", "https://[2001:db8::1]"],
    ["the IPv6 address of this computer", "https://[::1]"],
    ["an IPv6 address with a port", "https://[2001:db8::1]:8443"],
  ])(
    "gives nothing for %s: a link made of numbers is not worth passing on, and no friend could open the private ones",
    (_label, origin) => {
      expect(
        appAddress({ origin, pathname: "/", search: "", hash: "" }),
      ).toBeUndefined();
    },
  );

  test("even plain http to this computer over IPv6 gives nothing", () => {
    expect(
      appAddress({
        origin: "http://[::1]:5173",
        pathname: "/",
        search: "",
        hash: "",
      }),
    ).toBeUndefined();
  });

  test("a name that only looks like an address is not taken for one", () => {
    expect(
      appAddress({
        origin: "https://10.example.dev",
        pathname: "/",
        search: "",
        hash: "",
      }),
    ).toBe("https://10.example.dev/");
  });

  test("gives nothing for a private network address, which a friend could not open", () => {
    for (const origin of [
      "https://192.168.0.10",
      "https://10.0.0.5",
      "https://172.16.0.1",
    ]) {
      expect(
        appAddress({ origin, pathname: "/", search: "", hash: "" }),
        origin,
      ).toBeUndefined();
    }
  });
});

describe("shareApp", () => {
  test("opens the share sheet with the title, the words and the address", async () => {
    const share = vi.fn(async (_data: ShareData) => undefined);
    const { env } = setup({ share });

    const result = await shareApp(env, SHARED);

    expect(result).toBe("shared");
    expect(share).toHaveBeenCalledWith(SHARED);
  });

  test("calls share and canShare on the navigator itself, as real browsers require", async () => {
    const { env, calledOn } = setup({
      share: async () => undefined,
      canShare: () => true,
    });

    await shareApp(env, SHARED);

    expect(calledOn).toEqual([env.navigator, env.navigator]);
  });

  test("does not use the share sheet when the browser says it cannot share this", async () => {
    const share = vi.fn(async () => undefined);
    const writeText = vi.fn(async () => undefined);
    const { env } = setup({ share, canShare: () => false, writeText });

    const result = await shareApp(env, SHARED);

    expect(share).not.toHaveBeenCalled();
    expect(result).toBe("copied");
  });

  test("copies the address when there is no share sheet", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    const { env, calledOn, clipboard } = setup({ writeText });

    const result = await shareApp(env, SHARED);

    expect(result).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(SHARED.url);
    // The clipboard is called on the clipboard object, not on the navigator.
    expect(calledOn).toEqual([clipboard]);
  });

  test("reports 'cancelled' when the person closes the share sheet, and copies nothing", async () => {
    const writeText = vi.fn(async () => undefined);
    const { env } = setup({
      share: async () => {
        throw Object.assign(new Error("closed"), { name: "AbortError" });
      },
      writeText,
    });

    expect(await shareApp(env, SHARED)).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  test("copies instead when sharing fails for another reason", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    const { env } = setup({
      share: async () => {
        throw new Error("not allowed");
      },
      writeText,
    });

    expect(await shareApp(env, SHARED)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith(SHARED.url);
  });

  test("reports 'failed' when there is neither a share sheet nor a clipboard", async () => {
    const { env } = setup({});

    expect(await shareApp(env, SHARED)).toBe("failed");
  });

  test("reports 'failed' when copying is refused", async () => {
    const { env } = setup({
      writeText: async () => {
        throw new Error("denied");
      },
    });

    expect(await shareApp(env, SHARED)).toBe("failed");
  });

  test("shares only what it was given: no data of the person is added", async () => {
    const share = vi.fn(async (_data: ShareData) => undefined);
    const { env } = setup({ share });

    await shareApp(env, SHARED);

    expect(Object.keys(share.mock.calls[0]?.[0] ?? {}).sort()).toEqual([
      "text",
      "title",
      "url",
    ]);
  });
});
