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

describe("the sheet of one thing", () => {
  // A filter on an element keeps its fixed children inside it, so the sheet for moving, which is
  // fixed to the screen and written inside this one, would be trapped. The glass goes on a layer.
  test("has its glass on a layer behind, not on itself", () => {
    const rules = [...css.matchAll(/^\.sheet \{[^}]*\}/gm)].map((m) => m[0]);
    expect(rules.join()).not.toContain("backdrop-filter");
    expect(css).toMatch(/\.sheet::before \{[^}]*backdrop-filter/);
  });
});

describe("the tile that takes a picture of a new place", () => {
  // Its words are white like those of the other tiles, so a white tile made them vanish.
  test("is not filled with the accent colour, which is the colour of its words", () => {
    const rule = css.match(/^\.cover\.new \{[^}]*\}/m)?.[0] ?? "";
    expect(rule).toContain("background: var(--glass)");
  });
});

describe("motion", () => {
  test("is turned off for people who ask their phone for less of it", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
  });
});

describe("the camera screen", () => {
  // A live video is drawn above what merely follows it, so the shutter was buried under it.
  test("lifts its buttons above the video", () => {
    const rule = css.match(/^\.camera-buttons \{[^}]*\}/m)?.[0] ?? "";
    expect(rule).toContain("position: absolute");
    expect(rule).toContain("z-index: 1");
  });
});
