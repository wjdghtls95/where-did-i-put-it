import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { browseTexts, savedOn } from "../../../src/client/ui/messages";

const file = (path: string) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

describe("savedOn", () => {
  const now = new Date(2026, 11, 28).getTime();

  test("names month and day for this year", () => {
    expect(savedOn(new Date(2026, 3, 2).getTime(), now)).toBe(
      "4월 2일에 넣었어요",
    );
  });

  test("adds the year for an older one", () => {
    expect(savedOn(new Date(2025, 10, 30).getTime(), now)).toBe(
      "2025년 11월 30일에 넣었어요",
    );
  });
});

describe("browseTexts", () => {
  test("states the numbers it is given", () => {
    expect(browseTexts.count(3)).toBe("3개");
    expect(browseTexts.found(2)).toContain("2개");
    expect(browseTexts.others(4)).toContain("4");
  });
});

describe("the page", () => {
  const html = file("index.html");
  const find = html.slice(
    html.indexOf('id="view-find"'),
    html.indexOf('id="view-add"'),
  );

  test("has one search box and no choice between things and places", () => {
    expect(find).toContain('id="query"');
    expect(html).not.toContain("mode-item");
    expect(html).not.toContain("mode-place");
  });

  test("the first screen has a place for places, recent things and search results", () => {
    for (const id of ["places", "recent", "results", "results-message"]) {
      expect(find, id).toContain(`id="${id}"`);
    }
  });

  test("a screen for one thing or one place exists and starts hidden", () => {
    expect(html).toMatch(/<div[^>]*id="detail"[^>]*\bhidden\b/);
  });

  test("the detail screen is really not drawn when hidden", () => {
    expect(file("src/client/ui/style.css")).toMatch(
      /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/,
    );
  });
});
