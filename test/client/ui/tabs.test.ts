import { describe, expect, test } from "vitest";
import { moveTab, TAB_NAMES } from "../../../src/client/ui/tabs";

describe("moveTab", () => {
  test("the first screen is the one for finding things", () => {
    expect(TAB_NAMES[0]).toBe("find");
  });

  test("moves to the next tab and the one before", () => {
    expect(moveTab("find", 1)).toBe("add");
    expect(moveTab("add", 1)).toBe("settings");
    expect(moveTab("settings", -1)).toBe("add");
    expect(moveTab("add", -1)).toBe("find");
  });

  test("goes around at the ends, in both directions", () => {
    expect(moveTab("settings", 1)).toBe("find");
    expect(moveTab("find", -1)).toBe("settings");
  });

  test("every tab can be reached from every other by moving on", () => {
    for (const start of TAB_NAMES) {
      const seen = new Set([start]);
      let at = start;
      for (let i = 0; i < TAB_NAMES.length; i += 1) {
        at = moveTab(at, 1);
        seen.add(at);
      }
      expect(seen.size).toBe(TAB_NAMES.length);
    }
  });
});
