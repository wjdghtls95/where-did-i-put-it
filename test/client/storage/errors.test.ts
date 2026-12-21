import { describe, expect, test } from "vitest";
import { toStorageError } from "../../../src/client/storage/errors";

describe("toStorageError", () => {
  test("maps a full-storage error to QUOTA", () => {
    const err = new DOMException("full", "QuotaExceededError");
    expect(toStorageError(err).kind).toBe("QUOTA");
  });

  test("maps a blocked or unavailable store to UNAVAILABLE", () => {
    expect(toStorageError(new DOMException("x", "SecurityError")).kind).toBe(
      "UNAVAILABLE",
    );
    expect(
      toStorageError(new DOMException("x", "InvalidStateError")).kind,
    ).toBe("UNAVAILABLE");
  });

  test("maps anything else to UNKNOWN and keeps the original error", () => {
    const original = new Error("boom");
    const mapped = toStorageError(original);
    expect(mapped.kind).toBe("UNKNOWN");
    expect(mapped.cause).toBe(original);
  });
});
