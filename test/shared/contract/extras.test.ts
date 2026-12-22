import { describe, expect, test } from "vitest";
import { sharedConfig } from "../../../src/shared/config";
import {
  ignoredFields,
  looksLikeJpeg,
  photoMetaFromHeaders,
} from "../../../src/shared/contract/validate";

const { sync } = sharedConfig;
const h = sync.headers;

describe("looksLikeJpeg", () => {
  test("accepts the start every JPEG file has", () => {
    expect(looksLikeJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe(
      true,
    );
  });

  test("rejects text, an empty file, and a file too short to tell", () => {
    expect(looksLikeJpeg(new TextEncoder().encode("hello world"))).toBe(false);
    expect(looksLikeJpeg(new Uint8Array([]))).toBe(false);
    expect(looksLikeJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
  });

  test("rejects a PNG and a file that only has the marker in the middle", () => {
    expect(
      looksLikeJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0xd8, 0xff])),
    ).toBe(false);
  });
});

describe("ignoredFields", () => {
  test("lists the names the checker did not keep", () => {
    expect(ignoredFields({ id: "a", extra: 1, more: 2 }, { id: "a" })).toEqual([
      "extra",
      "more",
    ]);
  });

  test("lists nothing when everything was kept, and for a body that is not an object", () => {
    expect(ignoredFields({ id: "a" }, { id: "a" })).toEqual([]);
    expect(ignoredFields(null, { id: "a" })).toEqual([]);
    expect(ignoredFields([1, 2], { id: "a" })).toEqual([]);
  });

  test("gives only names, never the values", () => {
    expect(ignoredFields({ secret: "hunter2" }, {})).toEqual(["secret"]);
  });
});

describe("photoMetaFromHeaders", () => {
  const good = {
    [h.contentType]: sync.photoMime,
    [h.sha256]: "a".repeat(sync.sha256Length),
    [h.width]: "640",
    [h.height]: "480",
    [h.createdAt]: "1000",
  };

  test("builds the facts about a photo from the headers and the byte count", () => {
    expect(photoMetaFromHeaders("ph-1", good, 1234)).toEqual({
      id: "ph-1",
      mime: sync.photoMime,
      width: 640,
      height: 480,
      bytes: 1234,
      sha256: "a".repeat(sync.sha256Length),
      createdAt: 1000,
    });
  });

  test("an empty number header is not zero", () => {
    for (const key of [h.width, h.height, h.createdAt]) {
      const built = photoMetaFromHeaders("ph-1", { ...good, [key]: "" }, 10);
      expect(Object.values(built).some((v) => Number.isNaN(v))).toBe(true);
    }
  });

  test("a missing or non-numeric number header becomes a value the checker rejects", () => {
    const pairs = [
      [h.width, "width"],
      [h.height, "height"],
      [h.createdAt, "createdAt"],
    ] as const;
    for (const [header, field] of pairs) {
      const missing: Record<string, string> = { ...good };
      delete missing[header];
      const built = photoMetaFromHeaders("ph-1", missing, 10);
      expect(Number.isSafeInteger(built[field])).toBe(false);
    }
    const letters = photoMetaFromHeaders(
      "ph-1",
      { ...good, [h.width]: "12px" },
      10,
    );
    expect(Number.isNaN(letters.width)).toBe(true);
  });

  test("ignores the case of header names", () => {
    const upper = Object.fromEntries(
      Object.entries(good).map(([k, v]) => [k.toUpperCase(), v]),
    );
    expect(photoMetaFromHeaders("ph-1", upper, 1).sha256).toBe(good[h.sha256]);
  });
});
