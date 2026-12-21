import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  AREAS,
  findViolations,
  importsOf,
  resolveImport,
  type SourceFile,
} from "./boundaries";

const file = (path: string, ...imports: string[]): SourceFile => ({
  path,
  imports,
});

describe("importsOf", () => {
  test("finds every kind of import and re-export", () => {
    const source = [
      `import { a } from "./a";`,
      `import type { B } from "../b";`,
      `import "./side-effect";`,
      `export { c } from "./c";`,
      `export * from "./d";`,
      `const e = await import("./e");`,
    ].join("\n");
    expect(importsOf(source)).toEqual([
      "./a",
      "../b",
      "./side-effect",
      "./c",
      "./d",
      "./e",
    ]);
  });

  test("ignores words inside strings that only look like imports", () => {
    expect(importsOf(`const text = "no import here";`)).toEqual([]);
  });
});

describe("resolveImport", () => {
  test("turns a relative import into a path from the project root", () => {
    expect(resolveImport("src/client/ui/main.ts", "../app/usecases")).toBe(
      "src/client/app/usecases",
    );
    expect(resolveImport("src/client/ui/main.ts", "./image")).toBe(
      "src/client/ui/image",
    );
    expect(
      resolveImport("src/shared/domain/x.ts", "../../client/ui/main"),
    ).toBe("src/client/ui/main");
  });

  test("returns nothing for a package import", () => {
    expect(resolveImport("src/client/ui/main.ts", "vite")).toBeUndefined();
  });
});

describe("findViolations", () => {
  test("a client file may use client and shared code", () => {
    expect(
      findViolations([
        file(
          "src/client/ui/main.ts",
          "../app/usecases",
          "../../shared/domain/records",
        ),
      ]),
    ).toEqual([]);
  });

  test("a server file may use server and shared code", () => {
    expect(
      findViolations([
        file(
          "src/server/api/routes.ts",
          "./handlers",
          "../../shared/domain/records",
        ),
      ]),
    ).toEqual([]);
  });

  test("the server must not use client code, and the client must not use server code", () => {
    const found = findViolations([
      file("src/server/api/routes.ts", "../../client/app/usecases"),
      file("src/client/ui/main.ts", "../../server/api/routes"),
    ]);
    expect(found.map((v) => v.file)).toEqual([
      "src/server/api/routes.ts",
      "src/client/ui/main.ts",
    ]);
  });

  test("shared code must not use client or server code", () => {
    const found = findViolations([
      file("src/shared/domain/records.ts", "../../client/ui/main"),
      file("src/shared/domain/places.ts", "../../server/api/routes"),
    ]);
    expect(found.length).toBe(2);
  });

  test("shared code must not depend on any package", () => {
    expect(
      findViolations([file("src/shared/domain/records.ts", "lodash")]).length,
    ).toBe(1);
  });

  test("client and server code may use packages", () => {
    expect(
      findViolations([
        file("src/client/ui/main.ts", "vite"),
        file("src/server/api/routes.ts", "express"),
      ]),
    ).toEqual([]);
  });

  test("every source file must live in one of the areas", () => {
    const found = findViolations([file("src/stray.ts")]);
    expect(found.length).toBe(1);
    expect(found[0]?.reason).toContain("area");
  });

  test("a violation tells which file, what it imported and why", () => {
    const [violation] = findViolations([
      file("src/shared/domain/records.ts", "../../client/ui/main"),
    ]);
    expect(violation).toMatchObject({
      file: "src/shared/domain/records.ts",
      imported: "src/client/ui/main",
    });
    expect(violation?.reason.length).toBeGreaterThan(0);
  });
});

describe("the real source files", () => {
  const root = new URL("../../", import.meta.url);
  const sources = readdirSync(new URL("src", root), { recursive: true })
    .filter((p) => p.endsWith(".ts"))
    .map((p) => ({
      path: `src/${p}`,
      imports: importsOf(readFileSync(new URL(`src/${p}`, root), "utf8")),
    }));

  test("there are source files to check", () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  test("no file crosses an area boundary", () => {
    expect(findViolations(sources)).toEqual([]);
  });

  test("the areas are the ones the rules know about", () => {
    expect(AREAS).toEqual(["shared", "client", "server"]);
  });
});
