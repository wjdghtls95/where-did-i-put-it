import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { beforeAll, describe, expect, test } from "vitest";
import { clientConfig } from "../../src/client/config";

const root = new URL("../../", import.meta.url).pathname;
const rules = clientConfig.serviceWorker;

let out = "";

/** Builds the app and the worker into a temporary folder, as `npm run build` does. */
beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), "wdip-build-"));

  const common = {
    root,
    logLevel: "silent" as const,
    configFile: false as const,
  };

  // The page and its files first.
  await build({
    ...common,
    base: "./",
    build: { outDir: out, emptyOutDir: true },
  });

  // Then the worker, from the same settings file that `npm run build` uses.
  await build({
    root,
    logLevel: "silent",
    configFile: join(root, "vite.sw.config.ts"),
    build: { outDir: out, emptyOutDir: false },
  });
}, 60_000);

describe("the built app", () => {
  test("has the worker at the top of the app, under the name the page registers", () => {
    expect(existsSync(join(out, rules.scriptFile))).toBe(true);
  });

  test("the worker is one self-contained file: browsers load it without module support", () => {
    const code = readFileSync(join(out, rules.scriptFile), "utf8");

    // A module worker is not read by every iPhone; an `import` line would stop it from starting.
    expect(code).not.toMatch(/^\s*import[\s{*"']/m);
    expect(code).not.toMatch(/^\s*export[\s{*]/m);
  });

  test("the worker carries the name of the saved-files place from the settings", () => {
    const code = readFileSync(join(out, rules.scriptFile), "utf8");

    expect(code).toContain(rules.cacheName);
  });

  test("the page and its built files are where the worker expects them", () => {
    expect(existsSync(join(out, "index.html"))).toBe(true);

    const built = readdirSync(join(out, rules.assetsFolder));
    expect(built.some((name) => name.endsWith(".js"))).toBe(true);
    expect(built.some((name) => name.endsWith(".css"))).toBe(true);
  });

  test("the worker is not one of the hashed files, so its name never changes", () => {
    const built = readdirSync(join(out, rules.assetsFolder));

    expect(built.some((name) => name.startsWith("sw"))).toBe(false);
  });

  test("the manifest and the icons are copied, so they can be saved too", () => {
    for (const file of rules.staticFiles) {
      expect(existsSync(join(out, file)), file).toBe(true);
    }

    for (const folder of rules.staticFolders) {
      expect(existsSync(join(out, folder)), folder).toBe(true);
    }
  });
});
