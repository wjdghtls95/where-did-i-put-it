import { describe, expect, test } from "vitest";
import { createPlace, samePlaceName } from "../../../src/shared/domain/places";
import type { Deps } from "../../../src/shared/domain/records";

function makeDeps(): Deps {
  let n = 0;
  let t = 2000;
  return {
    newId: () => `place-${++n}`,
    now: () => ++t,
  };
}

describe("createPlace", () => {
  test("trims the ends and collapses runs of whitespace", () => {
    const result = createPlace({ name: "  서랍   2번  " }, makeDeps());
    expect(result.ok && result.value.name).toBe("서랍 2번");
  });

  test("rejects an empty or whitespace-only name", () => {
    expect(createPlace({ name: "" }, makeDeps())).toEqual({
      ok: false,
      error: "EMPTY",
    });
    expect(createPlace({ name: " \n" }, makeDeps())).toEqual({
      ok: false,
      error: "EMPTY",
    });
  });

  test("accepts 100 characters and rejects 101 (emoji counts as one)", () => {
    expect(createPlace({ name: "a".repeat(100) }, makeDeps()).ok).toBe(true);
    expect(createPlace({ name: "a".repeat(101) }, makeDeps())).toEqual({
      ok: false,
      error: "TOO_LONG",
    });
    expect(createPlace({ name: "📦".repeat(100) }, makeDeps()).ok).toBe(true);
  });

  test("gives each place its own id and creation time", () => {
    const deps = makeDeps();
    const a = createPlace({ name: "서랍" }, deps);
    const b = createPlace({ name: "책상" }, deps);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.value.id).not.toBe(b.value.id);
      expect(a.value.createdAt).toBe(2001);
    }
  });
});

describe("samePlaceName", () => {
  test("treats names that differ only by case or spacing as the same place", () => {
    expect(samePlaceName("서랍 2번", "서랍2번")).toBe(true);
    expect(samePlaceName("Desk Drawer", "desk  drawer")).toBe(true);
  });

  test("treats different names as different places", () => {
    expect(samePlaceName("서랍 2번", "서랍 3번")).toBe(false);
  });
});
