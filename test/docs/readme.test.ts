import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const readme = readFileSync(root("README.md"), "utf8");
const scripts = Object.keys(
  JSON.parse(readFileSync(root("package.json"), "utf8")).scripts,
);

// Folders and files in the repository that the README may point at.
const REPO_ROOTS = [
  "src/",
  "test/",
  "public/",
  "scripts/",
  ".github/",
  ".githooks/",
  "docs/",
];

describe("README", () => {
  test("does not claim that nothing works", () => {
    expect(readme).not.toMatch(/nothing works/i);
  });

  test("has the Korean name next to the English one", () => {
    expect(readme).toContain("어디뒀지");
  });

  test("has the sections a newcomer looks for", () => {
    for (const heading of [
      "What it does",
      "Status",
      "Try it",
      "How it is organized",
      "Privacy and security",
      "Development",
      "License",
    ]) {
      expect(readme, heading).toMatch(new RegExp(`^## ${heading}\\s*$`, "m"));
    }
  });

  test("every npm script it mentions exists in package.json", () => {
    const mentioned = [...readme.matchAll(/npm (?:run )?([a-z][a-z:-]*)/g)]
      .map((m) => m[1] ?? "")
      // `npm install` and `npm ci` are built-in commands, not scripts
      .filter((name) => !["install", "ci"].includes(name));
    expect(mentioned.length).toBeGreaterThan(0);
    for (const name of mentioned) {
      expect(scripts, `npm script "${name}"`).toContain(name);
    }
  });

  test("every repository path it mentions in code formatting exists", () => {
    const spans = [...readme.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] ?? "");
    const paths = spans.filter((s) => REPO_ROOTS.some((r) => s.startsWith(r)));
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      expect(existsSync(root(path.replace(/\/$/, ""))), path).toBe(true);
    }
  });

  test("names the same Node version as .nvmrc", () => {
    const major = readFileSync(root(".nvmrc"), "utf8").trim().split(".")[0];
    expect(readme).toMatch(new RegExp(`Node(?:\\.js)? ${major}\\b`));
  });

  test("says which license the project uses, and the license file exists", () => {
    expect(readme).toMatch(/^MIT\s*$/m);
    expect(existsSync(root("LICENSE"))).toBe(true);
  });

  test("states what is not built yet, so nobody relies on it", () => {
    expect(readme).toMatch(/not built/i);
    expect(readme).toMatch(/back ?up/i);
  });
});
