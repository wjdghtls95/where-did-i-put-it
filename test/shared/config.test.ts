import { describe, expect, test } from "vitest";
import { sharedConfig } from "../../src/shared/config";

/** Every number found anywhere inside a (nested) settings object. */
function numbersIn(value: unknown): number[] {
  if (typeof value === "number") {
    return [value];
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(numbersIn);
  }
  return [];
}

describe("shared config", () => {
  test("every number is a positive whole number", () => {
    const numbers = numbersIn(sharedConfig);
    expect(numbers.length).toBeGreaterThan(0);
    for (const n of numbers) {
      expect(Number.isInteger(n) && n > 0, String(n)).toBe(true);
    }
  });
});
