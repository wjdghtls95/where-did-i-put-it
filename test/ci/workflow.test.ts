import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const WORKFLOW = ".github/workflows/ci.yml";
const workflow = () => readFileSync(root(WORKFLOW), "utf8");

describe("CI workflow", () => {
  test("exists", () => {
    expect(existsSync(root(WORKFLOW))).toBe(true);
  });

  test("runs on pull requests and on pushes to main", () => {
    expect(workflow()).toMatch(/^on:\s*\n\s+pull_request:/m);
    expect(workflow()).toMatch(/push:\s*\n\s+branches:\s*\[main\]/);
  });

  test("never uses pull_request_target, which would run code from a fork with secrets", () => {
    expect(workflow()).not.toContain("pull_request_target");
  });

  test("only has read access to the repository and nowhere asks for write access", () => {
    expect(workflow()).toMatch(/^permissions:\s*\n\s+contents:\s*read\s*$/m);
    expect(workflow()).not.toMatch(/:\s*write\b/);
  });

  test("uses no secrets", () => {
    expect(workflow()).not.toContain("secrets.");
  });

  test("every action is pinned to a full commit hash, so a moved tag cannot change what runs", () => {
    const uses = [...workflow().matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)].map(
      (m) => m[1] ?? "",
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) {
      expect(action, action).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  test("installs exactly what the lock file says, without running install scripts", () => {
    expect(workflow()).toContain("npm ci --ignore-scripts");
    expect(workflow()).not.toMatch(/npm install\b/);
  });

  test("runs lint, type check, tests and build", () => {
    for (const script of ["lint", "typecheck", "test", "build"]) {
      expect(workflow(), script).toMatch(
        // "npm test" and "npm run test" are the same command
        new RegExp(`run:\\s*npm (?:run )?${script}\\s*$`, "m"),
      );
    }
  });

  test("has a time limit, so a stuck run cannot hang for hours", () => {
    expect(workflow()).toMatch(/timeout-minutes:\s*\d+/);
  });

  test("takes the Node version from .nvmrc, the one place that names it", () => {
    expect(workflow()).toContain("node-version-file: .nvmrc");
  });
});

describe(".nvmrc", () => {
  test("names a Node version that the project says it supports", () => {
    const nvmrc = readFileSync(root(".nvmrc"), "utf8").trim();
    const wanted = Number(nvmrc.split(".")[0]);
    const engines = JSON.parse(readFileSync(root("package.json"), "utf8"))
      .engines.node as string;
    const minimum = Number(engines.replace(/[^0-9.]/g, "").split(".")[0]);
    expect(Number.isInteger(wanted)).toBe(true);
    expect(wanted).toBeGreaterThanOrEqual(minimum);
  });
});
