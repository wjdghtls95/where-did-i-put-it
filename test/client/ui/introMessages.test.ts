import { describe, expect, test } from "vitest";
import { introTexts } from "../../../src/client/ui/messages";

describe("introTexts", () => {
  test("has a title, three short steps and a start button", () => {
    const { title, steps, action } = introTexts();

    expect(title.length).toBeGreaterThan(0);
    expect(steps).toHaveLength(3);
    expect(action.length).toBeGreaterThan(0);
  });

  test("the steps say what the app does: write down, find, keep safe", () => {
    const [first = "", second = "", third = ""] = introTexts().steps;

    expect(first).toContain("사진");
    expect(second).toContain("찾");
    expect(third).toContain("백업");
  });

  test("each step is short enough for a phone screen", () => {
    for (const step of introTexts().steps) {
      expect(step.length).toBeLessThanOrEqual(60);
    }
  });

  test("does not say 폰: the app also runs on a computer or tablet", () => {
    expect(JSON.stringify(introTexts())).not.toContain("폰");
  });

  test("uses plain words: no technical terms", () => {
    const all = JSON.stringify(introTexts());

    expect(all).not.toMatch(/서버|토큰|IndexedDB|PWA|캐시|동기화/);
  });
});
