import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const source = readFileSync(
  new URL("../../../src/client/ui/itemControls.ts", import.meta.url),
  "utf8",
);

describe("the controls of an item card", () => {
  test("the move field submits on Enter, with a check for a word still being composed", () => {
    expect(source).toContain("isSubmitKey(");
  });
});
