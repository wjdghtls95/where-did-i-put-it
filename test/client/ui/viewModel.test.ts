import { describe, expect, test } from "vitest";
import type { AddRecordError } from "../../../src/client/app/usecases";
import type { StorageErrorKind } from "../../../src/client/storage/errors";
import { errorMessage, storageMessage } from "../../../src/client/ui/messages";
import { canSave } from "../../../src/client/ui/viewModel";

describe("canSave", () => {
  test("is false when the item name or the place is blank", () => {
    expect(canSave("", "서랍")).toBe(false);
    expect(canSave("볼펜", "")).toBe(false);
    expect(canSave("   ", "서랍")).toBe(false);
    expect(canSave("볼펜", " \n ")).toBe(false);
  });

  test("is true when both have text", () => {
    expect(canSave("볼펜", "서랍")).toBe(true);
  });
});

describe("errorMessage", () => {
  const all: AddRecordError[] = [
    "EMPTY",
    "TOO_LONG",
    "PLACE_REQUIRED",
    "PLACE_NAME_TOO_LONG",
  ];

  test("every error has its own readable message", () => {
    const messages = all.map((e) => errorMessage(e));
    for (const m of messages) {
      expect(m.length).toBeGreaterThan(0);
    }
    expect(new Set(messages).size).toBe(all.length);
  });

  test("tells the limit when a name is too long", () => {
    expect(errorMessage("TOO_LONG")).toContain("100");
    expect(errorMessage("PLACE_NAME_TOO_LONG")).toContain("100");
  });
});

describe("storageMessage", () => {
  test("each storage problem gets a different message", () => {
    const kinds: StorageErrorKind[] = ["QUOTA", "UNAVAILABLE", "UNKNOWN"];
    const messages = kinds.map(storageMessage);
    expect(new Set(messages).size).toBe(kinds.length);
    for (const m of messages) {
      expect(m.length).toBeGreaterThan(0);
    }
  });
});
