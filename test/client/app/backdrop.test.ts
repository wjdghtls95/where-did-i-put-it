import { describe, expect, test } from "vitest";
import { backdropPhotoId } from "../../../src/client/app/browse";

describe("the photo behind the glass", () => {
  test("is the photo of the first place that has one", () => {
    expect(
      backdropPhotoId({
        kind: "browse",
        places: [
          { id: "a", name: "창고", count: 0 },
          { id: "b", name: "옷장", count: 1, photoId: "p2" },
          { id: "c", name: "서랍", count: 0, photoId: "p3" },
        ],
        recent: [],
      }),
    ).toBe("p2");
  });

  test("is the cover of the first thing found while searching", () => {
    expect(
      backdropPhotoId({
        kind: "results",
        items: [
          { id: "a", name: "여권", createdAt: 1 },
          { id: "b", name: "패딩", createdAt: 2, coverPhotoId: "p9" },
        ],
      }),
    ).toBe("p9");
  });

  test("is none when nothing has a photo", () => {
    expect(backdropPhotoId({ kind: "empty" })).toBeUndefined();
    expect(backdropPhotoId({ kind: "no-match" })).toBeUndefined();
  });
});
