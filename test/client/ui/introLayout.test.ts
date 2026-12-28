import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const html = readFileSync(
  new URL("../../../index.html", import.meta.url),
  "utf8",
);

describe("the first-open card", () => {
  const find = html.slice(
    html.indexOf('id="view-find"'),
    html.indexOf('id="view-add"'),
  );

  test("is at the top of the find screen, before the search, and starts hidden", () => {
    expect(find).toMatch(/<[a-z]+[^>]*id="intro-card"[^>]*\bhidden\b/);
    expect(find.indexOf('id="intro-card"')).toBeGreaterThan(-1);
    expect(find.indexOf('id="intro-card"')).toBeLessThan(
      find.indexOf('id="query"'),
    );
  });

  test("its steps do not inherit the look of a search result, which every list item has by default", () => {
    // `li` is styled as a boxed result row with a photo column. The steps are plain lines of text,
    // so their own rule must take those parts back (a picture showed three boxes without this).
    const css = readFileSync(
      new URL("../../../src/client/ui/style.css", import.meta.url),
      "utf8",
    );
    const rule = /\.steps li\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(rule).toMatch(/display:\s*list-item/);
    expect(rule).toMatch(/grid-template-columns:\s*none/);
    expect(rule).toMatch(/padding:\s*0/);
    expect(rule).toMatch(/border:\s*0|border:\s*none/);
    expect(rule).toMatch(/background:\s*none|background:\s*transparent/);
    expect(rule).toMatch(/cursor:\s*default/);
  });

  test("leaves a gap under itself, so it does not touch the search choice below", () => {
    const css = readFileSync(
      new URL("../../../src/client/ui/style.css", import.meta.url),
      "utf8",
    );
    const rule = /#intro-card\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    // A named space from the style sheet, never a loose number.
    expect(rule).toMatch(/margin-bottom:\s*var\(--(gap|space-\d)\)/);
  });

  test("really disappears when hidden: a card style that sets `display` would otherwise keep it on screen", () => {
    const css = readFileSync(
      new URL("../../../src/client/ui/style.css", import.meta.url),
      "utf8",
    );
    const rule = /#intro-card\[hidden\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(rule).toMatch(/display:\s*none/);
  });

  test("has a title, a list for the steps and a start button", () => {
    for (const id of ["intro-title", "intro-steps", "intro-start"]) {
      expect(find, id).toContain(`id="${id}"`);
    }
    expect(find).toMatch(/<ol[^>]*id="intro-steps"/);
  });
});
