import { describe, expect, test } from "vitest";
import { clientConfig } from "../../../src/client/config";
import { strategyFor } from "../../../src/client/sw/strategy";

const rules = clientConfig.serviceWorker;

// The app lives under a sub-path (as on GitHub Pages), so the rules must work relative to it.
const SCOPE = "https://phone.example/where-did-i-put-it/";

/** A request for a file inside the app. */
const inApp = (path: string, method = "GET", mode = "cors") => ({
  url: `${SCOPE}${path}`,
  method,
  mode,
});

describe("strategyFor", () => {
  test("opening the app is network-first, so a new version shows up, with the saved copy as the fallback", () => {
    expect(strategyFor(inApp("", "GET", "navigate"), SCOPE, rules)).toBe(
      "network-first",
    );
    expect(
      strategyFor(inApp("index.html", "GET", "navigate"), SCOPE, rules),
    ).toBe("network-first");
  });

  test("built files with a hash in their name never change, so they come from the saved copy first", () => {
    expect(
      strategyFor(inApp(`${rules.assetsFolder}index-abc123.js`), SCOPE, rules),
    ).toBe("cache-first");
    expect(
      strategyFor(inApp(`${rules.assetsFolder}index-abc123.css`), SCOPE, rules),
    ).toBe("cache-first");
  });

  test("the manifest and the icons are shown from the saved copy while a fresh one is fetched", () => {
    for (const file of rules.staticFiles) {
      expect(strategyFor(inApp(file), SCOPE, rules)).toBe(
        "stale-while-revalidate",
      );
    }

    for (const folder of rules.staticFolders) {
      expect(strategyFor(inApp(`${folder}icon-192.png`), SCOPE, rules)).toBe(
        "stale-while-revalidate",
      );
    }
  });

  test("the worker's own file is never kept, or a new worker could never be found", () => {
    expect(strategyFor(inApp(rules.scriptFile), SCOPE, rules)).toBe(
      "network-only",
    );
  });

  test("anything that is not a plain read is left alone", () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "HEAD"]) {
      expect(
        strategyFor(inApp(`${rules.assetsFolder}x.js`, method), SCOPE, rules),
      ).toBe("network-only");
    }
  });

  test("other web addresses, such as the user's own server, are left alone", () => {
    const other = {
      url: "https://my-mac.example.ts.net:8443/ping",
      method: "GET",
      mode: "cors",
    };

    expect(strategyFor(other, SCOPE, rules)).toBe("network-only");
  });

  test("a different app on the same site is left alone", () => {
    const sibling = {
      url: "https://phone.example/blog/assets/x.js",
      method: "GET",
      mode: "cors",
    };

    expect(strategyFor(sibling, SCOPE, rules)).toBe("network-only");
  });

  test("a file the rules do not name is left alone, so no answer from a server is kept by mistake", () => {
    for (const path of ["ping", "records/r-1", "pair", "something.json"]) {
      expect(strategyFor(inApp(path), SCOPE, rules)).toBe("network-only");
    }
  });

  test("a name that only starts like a folder is not that folder", () => {
    expect(strategyFor(inApp("assets-old/x.js"), SCOPE, rules)).toBe(
      "network-only",
    );
    expect(strategyFor(inApp("icons.json"), SCOPE, rules)).toBe("network-only");
  });

  test("a query on a built file does not change how it is handled", () => {
    expect(
      strategyFor(inApp(`${rules.assetsFolder}x.js?v=2`), SCOPE, rules),
    ).toBe("cache-first");
  });

  test("a scope at the top of the site works the same way", () => {
    const top = "https://phone.example/";
    const asset = {
      url: `${top}${rules.assetsFolder}x.js`,
      method: "GET",
      mode: "cors",
    };

    expect(strategyFor(asset, top, rules)).toBe("cache-first");
  });

  test("an address that is not a web address is left alone instead of failing", () => {
    expect(
      strategyFor(
        { url: "not a url", method: "GET", mode: "cors" },
        SCOPE,
        rules,
      ),
    ).toBe("network-only");
  });

  test("another site with the same folder names is still left alone", () => {
    const lookAlike = {
      url: `https://other.example/where-did-i-put-it/${rules.assetsFolder}x.js`,
      method: "GET",
      mode: "cors",
    };

    expect(strategyFor(lookAlike, SCOPE, rules)).toBe("network-only");
  });

  test("a file outside the app is left alone even if its name, cut to the app's length, would look like a built file", () => {
    // Without a proper check of the folder, cutting off "the app's part" would leave a built-looking name.
    const appPartLength = new URL(SCOPE).pathname.length;
    const decoy = {
      url: `https://phone.example/${"x".repeat(appPartLength - 1)}${rules.assetsFolder}x.js`,
      method: "GET",
      mode: "cors",
    };

    expect(strategyFor(decoy, SCOPE, rules)).toBe("network-only");
  });

  test("the worker's own file stays out of the saved files even if the settings would otherwise cover it", () => {
    const careless = {
      ...rules,
      staticFiles: [...rules.staticFiles, rules.scriptFile],
    };

    expect(strategyFor(inApp(rules.scriptFile), SCOPE, careless)).toBe(
      "network-only",
    );
  });
});
