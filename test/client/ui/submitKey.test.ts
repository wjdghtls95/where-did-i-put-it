import { describe, expect, test } from "vitest";
import { isSubmitKey } from "../../../src/client/ui/submitKey";

describe("isSubmitKey", () => {
  test("Enter on a finished word submits", () => {
    expect(isSubmitKey({ key: "Enter", isComposing: false, keyCode: 13 })).toBe(
      true,
    );
  });

  test("Enter that ends a Korean word being composed does not submit", () => {
    // The browser says so with isComposing; some report the key code 229 instead.
    expect(isSubmitKey({ key: "Enter", isComposing: true, keyCode: 13 })).toBe(
      false,
    );
    expect(
      isSubmitKey({ key: "Enter", isComposing: false, keyCode: 229 }),
    ).toBe(false);
  });

  test.each(["a", "ㄱ", "Tab", "Escape", " ", "NumpadEnter", "enter", ""])(
    "the key %j does not submit",
    (key) => {
      expect(isSubmitKey({ key, isComposing: false, keyCode: 0 })).toBe(false);
    },
  );
});
