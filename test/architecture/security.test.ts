import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  findDangerous,
  findUnreviewedJsonReaders,
  JSON_READERS,
  READS_JSON,
} from "./security";

describe("findDangerous", () => {
  test.each([
    ["innerHTML", "box.innerHTML = name;"],
    ["outerHTML", "box.outerHTML = name;"],
    ["insertAdjacentHTML", 'box.insertAdjacentHTML("beforeend", name);'],
    ["document.write", "document.write(name);"],
    ["document.writeln", "document.writeln(name);"],
    ["createContextualFragment", "range.createContextualFragment(name);"],
    ["srcdoc", "frame.srcdoc = name;"],
    ["eval", "eval(name);"],
    ["new Function", "new Function(name)();"],
    ["setTimeout with a string", 'setTimeout("run()", 10);'],
    ["setInterval with a template string", "setInterval(`run()`, 10);"],
    ["importScripts", "importScripts(address);"],
    ["window.open", "window.open(address);"],
    ["setting location", "location = address;"],
    ["setting location.href", "location.href = address;"],
    ["postMessage", 'frame.postMessage(data, "*");'],
  ])("flags %s", (_label, line) => {
    expect(findDangerous("src/client/x.ts", line)).toHaveLength(1);
  });

  test("says which line and why", () => {
    const found = findDangerous(
      "src/client/x.ts",
      ["const a = 1;", "box.innerHTML = name;"].join("\n"),
    );

    expect(found).toEqual([
      {
        file: "src/client/x.ts",
        line: 2,
        text: "box.innerHTML = name;",
        why: "turns text into markup",
      },
    ]);
  });

  test.each([
    ["textContent", "box.textContent = name;"],
    ["setTimeout with a function", "setTimeout(() => run(), 10);"],
    ["reading location", "const where = location.hash;"],
    ["comparing location", "if (location.hash === next) {}"],
    ["setting a hash-free value in a name", "const locationName = 1;"],
    ["a word that contains eval", "const retrieval = 1;"],
    [
      "setAttribute with a plain value",
      'box.setAttribute("aria-pressed", "true");',
    ],
  ])("lets %s through", (_label, line) => {
    expect(findDangerous("src/client/x.ts", line)).toEqual([]);
  });

  test("ignores the words in comments", () => {
    const source = [
      "// never use innerHTML here",
      "/* eval(name) is banned",
      "   and so is document.write(x) */",
      "const a = 1; // window.open(a)",
    ].join("\n");

    expect(findDangerous("src/client/x.ts", source)).toEqual([]);
  });

  test("finds the same line twice if two different problems are on it", () => {
    const found = findDangerous(
      "src/client/x.ts",
      "box.innerHTML = eval(name);",
    );

    expect(found.map((f) => f.why).sort()).toEqual([
      "runs text as code",
      "turns text into markup",
    ]);
  });
});

describe("findDangerous: text in quotes is not a comment", () => {
  test.each([
    [
      "a web address",
      'const url = "https://example.test"; box.innerHTML = name;',
    ],
    [
      "single quotes",
      "const url = 'https://example.test'; box.innerHTML = name;",
    ],
    [
      "a template string",
      "const url = `https://example.test`; box.innerHTML = name;",
    ],
    ["two slashes alone", "const s = '//'; box.innerHTML = name;"],
    ["a block-comment mark", 'const s = "/*"; box.innerHTML = name;'],
    ["an escaped quote", 'const s = "a\\"//b"; box.innerHTML = name;'],
    [
      "a quote of the other kind inside",
      'const s = "it\'s // fine"; box.innerHTML = name;',
    ],
  ])("still finds the problem after %s on the same line", (_label, line) => {
    expect(findDangerous("src/client/x.ts", line)).toHaveLength(1);
  });

  test("an apostrophe inside a template string that goes over several lines does not start a string", () => {
    const source = [
      "const a = `it's the first line",
      "and a second // with a mark`; box.innerHTML = name;",
    ].join("\n");

    expect(findDangerous("src/client/x.ts", source)).toHaveLength(1);
  });

  test("a template string that is closed ends there, so a comment after it is a comment", () => {
    const source = [
      "const a = `one`; // box.innerHTML = x",
      "const b = 1;",
    ].join("\n");

    expect(findDangerous("src/client/x.ts", source)).toEqual([]);
  });

  test("a real comment after code that has a quote is still a comment", () => {
    expect(
      findDangerous(
        "src/client/x.ts",
        'const a = "x"; // box.innerHTML = name',
      ),
    ).toEqual([]);
    expect(
      findDangerous("src/client/x.ts", "const a = 'x'; /* eval(name) */"),
    ).toEqual([]);
  });

  test("a quote inside a comment does not start a string", () => {
    expect(
      findDangerous(
        "src/client/x.ts",
        ["// it's a comment with an apostrophe", "box.innerHTML = name;"].join(
          "\n",
        ),
      ),
    ).toHaveLength(1);
  });

  test("a line with an unclosed quote (a quote inside a regular expression) is still scanned", () => {
    expect(
      findDangerous(
        "src/client/x.ts",
        "const r = /[\"']/; box.innerHTML = name;",
      ),
    ).toHaveLength(1);
  });
});

describe("findUnreviewedJsonReaders", () => {
  const file = (path: string, source: string) => ({ path, source });

  test("flags a file that reads JSON and is not on the list", () => {
    expect(
      findUnreviewedJsonReaders(
        [file("src/client/new.ts", "const x = JSON.parse(text);")],
        [],
      ),
    ).toEqual(["src/client/new.ts"]);
  });

  test("lets a listed file read JSON", () => {
    expect(
      findUnreviewedJsonReaders(
        [file("src/shared/ok.ts", "const x = JSON.parse(text);")],
        ["src/shared/ok.ts"],
      ),
    ).toEqual([]);
  });

  test.each([
    ["a response read as JSON", "const body = await response.json();"],
    ["a response read with spaces", "const body = await response . json ( );"],
    ["a request read as JSON", "const body = await request.json();"],
  ])("flags %s in a file that is not on the list", (_label, source) => {
    expect(
      findUnreviewedJsonReaders([file("src/client/new.ts", source)], []),
    ).toEqual(["src/client/new.ts"]);
  });

  test("lets a listed file read a response as JSON", () => {
    expect(
      findUnreviewedJsonReaders(
        [file("src/client/ok.ts", "const body = await response.json();")],
        ["src/client/ok.ts"],
      ),
    ).toEqual([]);
  });

  test("does not mind a property called json, a function named json or the word in a comment", () => {
    expect(
      findUnreviewedJsonReaders(
        [
          file("src/a.ts", "const kind = headers.json;"),
          file("src/b.ts", "// then response.json() reads it"),
          file("src/c.ts", "const x = 'response.json()';"),
        ],
        [],
      ),
    ).toEqual(["src/c.ts"]);
  });

  test("does not mind JSON.stringify or the word in a comment", () => {
    expect(
      findUnreviewedJsonReaders(
        [
          file("src/a.ts", "const t = JSON.stringify(x);"),
          file("src/b.ts", "// JSON.parse(text) is done in parse.ts"),
        ],
        [],
      ),
    ).toEqual([]);
  });
});

describe("the real source files", () => {
  const root = new URL("../../", import.meta.url);
  const files = readdirSync(new URL("src", root), { recursive: true })
    .filter((p) => p.endsWith(".ts"))
    .map((p) => ({
      path: `src/${p}`,
      source: readFileSync(new URL(`src/${p}`, root), "utf8"),
    }));

  test("there are files to scan", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  test("no code turns text into markup or code, or sends the page somewhere by data", () => {
    const found = files.flatMap((f) => findDangerous(f.path, f.source));

    expect(found).toEqual([]);
  });

  test("outside JSON is read only in the files that check it", () => {
    expect(findUnreviewedJsonReaders(files, JSON_READERS)).toEqual([]);
  });

  test("every file on the list of JSON readers still exists and still reads JSON", () => {
    for (const path of JSON_READERS) {
      const file = files.find((f) => f.path === path);

      expect(file, path).toBeDefined();
      expect(file?.source, path).toMatch(READS_JSON);
    }
  });
});
