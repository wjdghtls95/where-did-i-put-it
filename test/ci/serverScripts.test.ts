import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const pkg = JSON.parse(readFileSync(root("package.json"), "utf8")) as {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
};
const lock = JSON.parse(readFileSync(root("package-lock.json"), "utf8")) as {
  packages: Record<
    string,
    { version?: string; devDependencies?: Record<string, string> }
  >;
};

/** What every server script runs: the server's entry file, through the tool that runs TypeScript. */
const RUNNER = "vite-node";
const ENTRY = "src/server/main.ts";

describe("running the server", () => {
  test("the tool that runs it is declared, not only brought in by another package", () => {
    expect(pkg.devDependencies[RUNNER]).toBeDefined();
  });

  test("its version is written exactly (no ^ or ~), like the other tools", () => {
    expect(pkg.devDependencies[RUNNER]).toMatch(/^\d+\.\d+\.\d+$/);
  });

  test("the lock file agrees with package.json, so a clean install gets the same tool", () => {
    expect(lock.packages[""]?.devDependencies?.[RUNNER]).toBe(
      pkg.devDependencies[RUNNER],
    );
    expect(lock.packages[`node_modules/${RUNNER}`]?.version).toBe(
      pkg.devDependencies[RUNNER],
    );
  });

  test("the server's entry file exists", () => {
    expect(existsSync(root(ENTRY))).toBe(true);
  });

  test.each([
    ["server", ""],
    ["server:pair", " pair"],
    ["server:devices", " devices"],
    ["server:revoke", " revoke"],
  ])("`npm run %s` runs the entry file%s", (name, command) => {
    expect(pkg.scripts[name]).toBe(`${RUNNER} ${ENTRY}${command}`);
  });

  test("the commands the server understands are all reachable by a script", () => {
    const source = readFileSync(root("src/server/cli.ts"), "utf8");
    const known = ["pair", "devices", "revoke"];

    for (const command of known) {
      expect(source, command).toContain(`${command}:`);
      expect(pkg.scripts[`server:${command}`], command).toBeDefined();
    }
  });
});
