import { describe, expect, test } from "vitest";
import {
  photoAlt,
  placeNeedsPhotoHint,
  savedMessage,
} from "../../../src/client/ui/messages";

describe("texts that mention something typed by the user", () => {
  test("the saved message names the item", () => {
    expect(savedMessage("아끼는 볼펜")).toContain("아끼는 볼펜");
  });

  test("the description of a photo names what it shows", () => {
    expect(photoAlt("책상 서랍")).toContain("책상 서랍");
  });

  test("the hint to add a photo shows only for a place that is not saved yet", () => {
    expect(placeNeedsPhotoHint(true).length).toBeGreaterThan(0);
    expect(placeNeedsPhotoHint(false)).toBe("");
    // The photo is welcome but not required, and the hint must say so.
    expect(placeNeedsPhotoHint(true)).toContain("없어도");
  });
});
