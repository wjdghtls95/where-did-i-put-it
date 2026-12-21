import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { findHardcoded, findStray } from "./hardcoding";

describe("findHardcoded", () => {
  test("flags a number written inside an expression", () => {
    const found = findHardcoded("src/client/x.ts", "const a = size * 1024;");
    expect(found).toEqual([
      { file: "src/client/x.ts", line: 1, text: "const a = size * 1024;" },
    ]);
  });

  test("allows 0, 1, 2 and -1 standing alone", () => {
    const source = [
      "if (list.length > 0) {}",
      "const next = index + 1;",
      'text.padStart(2, "0");',
      "list.at(-1);",
    ].join("\n");
    expect(findHardcoded("src/client/x.ts", source)).toEqual([]);
  });

  test("allows a number in a top-level constant with a SCREAMING_CASE name", () => {
    const source = [
      "export const MAX_SIDE = 1280;",
      "const UUID_GROUPS = [8, 4, 4, 4, 12];",
    ].join("\n");
    expect(findHardcoded("src/client/x.ts", source)).toEqual([]);
  });

  test("does not allow a number in a constant that is not named like one", () => {
    expect(findHardcoded("src/client/x.ts", "const limit = 100;").length).toBe(
      1,
    );
  });

  test("allows anything in a config file", () => {
    expect(
      findHardcoded("src/client/config.ts", "const a = 1280 * 3;"),
    ).toEqual([]);
    expect(findHardcoded("src/shared/config.ts", "x: 1280,")).toEqual([]);
  });

  test("ignores numbers in comments", () => {
    const source = [
      "// at most 1280 px",
      "/** keeps 100 characters */",
      "/*",
      " * 4032 by 3024",
      " */",
      "const ok = true; // 99 problems",
    ].join("\n");
    expect(findHardcoded("src/client/x.ts", source)).toEqual([]);
  });

  test("a number inside a message is found too, because the message would go out of date", () => {
    expect(
      findHardcoded("src/client/m.ts", 'const m = "30MB 이하로 골라 주세요";')
        .length,
    ).toBe(1);
  });

  test("does not mistake digits that belong to a word for numbers", () => {
    const source = [
      'const a = "utf8";',
      "const b: ES2022 = null;",
      'const c = x.toString("base64");',
    ].join("\n");
    expect(findHardcoded("src/client/x.ts", source)).toEqual([]);
  });

  test("flags hexadecimal numbers and decimals", () => {
    expect(findHardcoded("src/client/x.ts", "a & 0x0f;").length).toBe(1);
    expect(findHardcoded("src/client/x.ts", "quality(0.8);").length).toBe(1);
  });
});

describe("findStray", () => {
  test("finds text outside the config file, and not inside it", () => {
    expect(
      findStray("src/client/main.ts", 'open("my-db");', "my-db").length,
    ).toBe(1);
    expect(
      findStray("src/client/config.ts", 'dbName: "my-db"', "my-db"),
    ).toEqual([]);
  });
});

describe("the real source files", () => {
  const root = new URL("../../", import.meta.url);
  const sources = readdirSync(new URL("src", root), { recursive: true })
    .filter((p) => p.endsWith(".ts"))
    .map((p) => ({
      path: `src/${p}`,
      source: readFileSync(new URL(`src/${p}`, root), "utf8"),
    }));

  test("no number is written straight into the code", () => {
    const found = sources.flatMap((s) => findHardcoded(s.path, s.source));
    expect(found).toEqual([]);
  });

  test("the name of the stored database is written in one place only", () => {
    const found = sources.flatMap((s) =>
      findStray(s.path, s.source, "where-did-i-put-it"),
    );
    expect(found).toEqual([]);
  });
});
