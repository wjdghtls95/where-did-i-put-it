import { describe, expect, test } from "vitest";
import { isLive, withUpdatedAt } from "../../../src/shared/domain/lifecycle";

describe("isLive", () => {
  test("an item without a deletion mark is alive", () => {
    expect(isLive({})).toBe(true);
    expect(isLive({ deletedAt: undefined })).toBe(true);
  });

  test("an item with a deletion mark is not alive, whatever the time is", () => {
    expect(isLive({ deletedAt: 5 })).toBe(false);
    expect(isLive({ deletedAt: 0 })).toBe(false);
  });
});

describe("withUpdatedAt", () => {
  test("fills in the update time from the creation time when it is missing", () => {
    expect(withUpdatedAt({ id: "a", createdAt: 5 })).toEqual({
      id: "a",
      createdAt: 5,
      updatedAt: 5,
    });
  });

  test("keeps an update time that is already there", () => {
    expect(withUpdatedAt({ createdAt: 5, updatedAt: 9 }).updatedAt).toBe(9);
  });

  test("returns a new object and does not change the one it was given", () => {
    const old = { createdAt: 5 };
    const filled = withUpdatedAt(old);
    expect(old).toEqual({ createdAt: 5 });
    expect(filled).not.toBe(old);
  });
});
