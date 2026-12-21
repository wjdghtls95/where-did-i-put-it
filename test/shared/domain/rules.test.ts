import { describe, expect, test } from "vitest";
import {
  BYTES_PER_MEGABYTE,
  checkImageFile,
  fitWithin,
  megabytes,
} from "../../../src/shared/domain/photos";
import { createPlace } from "../../../src/shared/domain/places";
import {
  createRecord,
  type Deps,
  normalizeName,
} from "../../../src/shared/domain/records";

// These tests give the rules small, unusual values. If a rule still used a number written
// inside its own code, the result would not follow the value given here.

const deps: Deps = { newId: () => "id", now: () => 1 };

describe("name rules given from outside", () => {
  test("normalizeName follows the limit it is given", () => {
    expect(normalizeName("abc", { nameMaxLength: 3 }).ok).toBe(true);
    expect(normalizeName("abcd", { nameMaxLength: 3 })).toEqual({
      ok: false,
      error: "TOO_LONG",
    });
    expect(normalizeName("a".repeat(150), { nameMaxLength: 200 }).ok).toBe(
      true,
    );
  });

  test("createRecord follows the limit it is given", () => {
    const input = { name: "abcd", placeId: "p" };
    expect(createRecord(input, deps, { nameMaxLength: 3 })).toEqual({
      ok: false,
      error: "TOO_LONG",
    });
    expect(createRecord(input, deps, { nameMaxLength: 4 }).ok).toBe(true);
  });

  test("createPlace follows the limit it is given", () => {
    expect(createPlace({ name: "abcd" }, deps, { nameMaxLength: 3 })).toEqual({
      ok: false,
      error: "TOO_LONG",
    });
    expect(createPlace({ name: "abcd" }, deps, { nameMaxLength: 4 }).ok).toBe(
      true,
    );
  });
});

describe("photo rules given from outside", () => {
  test("fitWithin follows the longest side it is given", () => {
    expect(fitWithin(400, 200, { maxSide: 100 })).toEqual({
      ok: true,
      value: { width: 100, height: 50 },
    });
    expect(fitWithin(400, 200, { maxSide: 1000 })).toEqual({
      ok: true,
      value: { width: 400, height: 200 },
    });
  });

  test("checkImageFile follows the size limit it is given", () => {
    const file = { type: "image/jpeg", size: 500 };
    expect(checkImageFile(file, { maxFileBytes: 500 }).ok).toBe(true);
    expect(checkImageFile(file, { maxFileBytes: 499 })).toEqual({
      ok: false,
      error: "TOO_BIG",
    });
  });
});

describe("megabytes", () => {
  // The one place where the number itself is the answer, so it is written out here.
  test("a megabyte is 1,048,576 bytes, as file sizes on a phone are counted", () => {
    expect(BYTES_PER_MEGABYTE).toBe(1_048_576);
  });

  test("tells a size in whole megabytes, rounding down", () => {
    expect(megabytes(30 * BYTES_PER_MEGABYTE)).toBe(30);
    expect(megabytes(BYTES_PER_MEGABYTE + 1)).toBe(1);
    expect(megabytes(BYTES_PER_MEGABYTE - 1)).toBe(0);
  });
});
