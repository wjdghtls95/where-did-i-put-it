import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { importsOf } from "./boundaries";

const root = new URL("../../", import.meta.url);
const read = (area: string) =>
  readdirSync(new URL(`src/${area}`, root), { recursive: true })
    .filter((p) => p.endsWith(".ts"))
    .map((p) => ({
      path: `src/${area}/${p}`,
      source: readFileSync(new URL(`src/${area}/${p}`, root), "utf8"),
    }));

const server = read("server");
const client = read("client");

describe("server rules that keep problems easy to place", () => {
  test("there are server files to check", () => {
    expect(server.length).toBeGreaterThan(0);
  });

  test("only db.ts uses node:sqlite, so a Node change breaks one file", () => {
    const users = server
      .filter((f) => importsOf(f.source).includes("node:sqlite"))
      .map((f) => f.path);
    expect(users).toEqual(["src/server/db.ts"]);
  });

  test("the app never uses Node-only modules (they would fail in the browser)", () => {
    const bad = client
      .filter((f) => importsOf(f.source).some((m) => m.startsWith("node:")))
      .map((f) => f.path);
    expect(bad).toEqual([]);
  });

  test("the server writes through the logger, never console, so nothing skips the privacy filter", () => {
    const bad = server
      .filter((f) => /\bconsole\./.test(f.source))
      .map((f) => f.path);
    expect(bad).toEqual([]);
  });

  test("only main.ts touches the process output", () => {
    const bad = server
      .filter((f) => /process\.(stdout|stderr)/.test(f.source))
      .map((f) => f.path)
      .filter((p) => p !== "src/server/main.ts");
    expect(bad).toEqual([]);
  });
});
