import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const source = readFileSync(
  new URL("../../../src/client/ui/itemControls.ts", import.meta.url),
  "utf8",
);

describe("the controls of an item card", () => {
  test("are one element that keeps every click from reaching the card", () => {
    // The card opens the place photo when it is clicked. A tap on the move field, on the question
    // or on the empty space between the buttons must not open it (a review found that it did when
    // the stop was set on the buttons only), so the whole block stops the click.
    expect(source).toMatch(
      /wrapper\.addEventListener\(\s*"click",\s*\(event\)\s*=>\s*event\.stopPropagation\(\)/,
    );
    expect(source).toMatch(/return \[wrapper\]/);
  });

  test("the move field submits on Enter, with a check for a word still being composed", () => {
    expect(source).toContain("isSubmitKey(");
  });
});
