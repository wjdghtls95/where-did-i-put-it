import { describe, expect, test } from "vitest";
import { sharedConfig } from "../../../src/shared/config";
import { checkImageFile, fitWithin } from "../../../src/shared/domain/photos";

const MAX_PHOTO_SIDE = sharedConfig.photo.maxSide;
const MAX_FILE_BYTES = sharedConfig.photo.maxFileBytes;

describe("fitWithin", () => {
  test("shrinks a landscape photo so the longer side is the limit, keeping the ratio", () => {
    expect(fitWithin(4000, 3000)).toEqual({
      ok: true,
      value: { width: MAX_PHOTO_SIDE, height: 960 },
    });
  });

  test("shrinks a portrait photo the same way", () => {
    expect(fitWithin(3000, 4000)).toEqual({
      ok: true,
      value: { width: 960, height: MAX_PHOTO_SIDE },
    });
  });

  test("never makes a small photo bigger", () => {
    expect(fitWithin(800, 600)).toEqual({
      ok: true,
      value: { width: 800, height: 600 },
    });
    expect(fitWithin(MAX_PHOTO_SIDE, MAX_PHOTO_SIDE)).toEqual({
      ok: true,
      value: { width: MAX_PHOTO_SIDE, height: MAX_PHOTO_SIDE },
    });
  });

  test("a very thin photo keeps at least one pixel on the short side", () => {
    expect(fitWithin(5000, 1)).toEqual({
      ok: true,
      value: { width: MAX_PHOTO_SIDE, height: 1 },
    });
  });

  test("a very thin tall photo keeps at least one pixel on the short side too", () => {
    expect(fitWithin(1, 5000)).toEqual({
      ok: true,
      value: { width: 1, height: MAX_PHOTO_SIDE },
    });
  });

  test("rejects zero, negative and non-number sizes", () => {
    for (const [w, h] of [
      [0, 100],
      [100, 0],
      [-5, 100],
      [100, -5],
      [Number.NaN, 100],
      [100, Number.POSITIVE_INFINITY],
    ] as const) {
      expect(fitWithin(w, h)).toEqual({ ok: false, error: "INVALID_SIZE" });
    }
  });
});

describe("checkImageFile", () => {
  test("accepts an image of normal size", () => {
    expect(checkImageFile({ type: "image/jpeg", size: 3_000_000 })).toEqual({
      ok: true,
      value: true,
    });
  });

  test("rejects a file that is not an image", () => {
    expect(checkImageFile({ type: "text/plain", size: 100 })).toEqual({
      ok: false,
      error: "NOT_IMAGE",
    });
    expect(checkImageFile({ type: "", size: 100 })).toEqual({
      ok: false,
      error: "NOT_IMAGE",
    });
  });

  test("rejects an empty file", () => {
    expect(checkImageFile({ type: "image/png", size: 0 })).toEqual({
      ok: false,
      error: "EMPTY",
    });
  });

  test("accepts exactly the size limit and rejects one byte more", () => {
    expect(
      checkImageFile({ type: "image/jpeg", size: MAX_FILE_BYTES }).ok,
    ).toBe(true);
    expect(
      checkImageFile({ type: "image/jpeg", size: MAX_FILE_BYTES + 1 }),
    ).toEqual({ ok: false, error: "TOO_BIG" });
  });
});
