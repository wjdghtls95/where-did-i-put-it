import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const css = readFileSync(
  new URL("../../../src/client/ui/style.css", import.meta.url),
  "utf8",
);

describe("hidden elements", () => {
  // A rule like `#camera-overlay { display: grid }` is stronger than a plain `[hidden]` rule,
  // so the camera screen covered the whole page from the start (issue 014).
  test("an element with the hidden attribute always stays hidden, whatever display it is given", () => {
    expect(css).toMatch(/\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);
  });
});
