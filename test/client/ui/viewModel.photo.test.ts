import { describe, expect, test } from "vitest";
import type { CameraError } from "../../../src/client/app/camera";
import type { PersistenceResult } from "../../../src/client/app/persistence";
import type { Found } from "../../../src/client/app/usecases";
import {
  cameraMessage,
  fileErrorMessage,
  imageErrorMessage,
  persistenceMessage,
} from "../../../src/client/ui/messages";
import {
  canSave,
  photoState,
  resultsView,
} from "../../../src/client/ui/viewModel";
import type { FileError, ImageError } from "../../../src/shared/domain/photos";

const distinctAndNonEmpty = (messages: string[]) => {
  for (const m of messages) {
    expect(m.length).toBeGreaterThan(0);
  }
  expect(new Set(messages).size).toBe(messages.length);
};

describe("canSave with photos", () => {
  test("a new place needs a photo before saving", () => {
    expect(
      canSave("볼펜", "서랍", { needsPlacePhoto: true, hasPlacePhoto: false }),
    ).toBe(false);
    expect(
      canSave("볼펜", "서랍", { needsPlacePhoto: true, hasPlacePhoto: true }),
    ).toBe(true);
  });

  test("a known place does not need a photo", () => {
    expect(
      canSave("볼펜", "서랍", { needsPlacePhoto: false, hasPlacePhoto: false }),
    ).toBe(true);
  });

  test("the photo never replaces a missing name or place", () => {
    expect(
      canSave("", "서랍", { needsPlacePhoto: true, hasPlacePhoto: true }),
    ).toBe(false);
    expect(
      canSave("볼펜", " ", { needsPlacePhoto: true, hasPlacePhoto: true }),
    ).toBe(false);
  });
});

describe("resultsView with photos", () => {
  test("each result carries the place photo id and the item photo id", () => {
    const found: Found = {
      record: {
        id: "r1",
        name: "볼펜",
        placeId: "p1",
        itemPhotoId: "item-photo",
        createdAt: 1,
        updatedAt: 1,
      },
      place: {
        id: "p1",
        name: "서랍",
        createdAt: 1,
        updatedAt: 1,
        photoId: "place-photo",
      },
    };
    const view = resultsView([found], 1);
    expect(view.kind === "list" && view.items[0]).toMatchObject({
      placePhotoId: "place-photo",
      itemPhotoId: "item-photo",
    });
  });
});

describe("photoState", () => {
  const stored = {
    id: "ph",
    mime: "image/jpeg",
    width: 1,
    height: 1,
    bytes: 1,
    data: new ArrayBuffer(1),
    createdAt: 1,
  };

  test("no photo id means there is nothing to show", () => {
    expect(photoState(undefined, undefined)).toEqual({ kind: "none" });
  });

  test("an id whose photo cannot be found shows a 'no photo' note instead of failing", () => {
    expect(photoState("ph", undefined)).toEqual({
      kind: "missing",
      message: "사진 없음",
    });
  });

  test("a found photo is ready to show", () => {
    expect(photoState("ph", stored)).toEqual({ kind: "ready" });
  });
});

describe("messages", () => {
  test("camera problems each have their own message, and permission is explained", () => {
    const kinds: CameraError[] = ["NOT_ALLOWED", "NOT_FOUND", "UNKNOWN"];
    distinctAndNonEmpty(kinds.map(cameraMessage));
    expect(cameraMessage("NOT_ALLOWED")).toContain("권한");
  });

  test("file problems each have their own message", () => {
    const kinds: FileError[] = ["NOT_IMAGE", "EMPTY", "TOO_BIG"];
    distinctAndNonEmpty(kinds.map((k) => fileErrorMessage(k)));
  });

  test("an unreadable image has its own message, different from the file problems", () => {
    const kinds: ImageError[] = [
      "NOT_IMAGE",
      "EMPTY",
      "TOO_BIG",
      "READ_FAILED",
    ];
    distinctAndNonEmpty(kinds.map((k) => imageErrorMessage(k)));
  });

  test("persistence results each have their own message", () => {
    const kinds: PersistenceResult[] = ["granted", "denied", "unsupported"];
    distinctAndNonEmpty(kinds.map(persistenceMessage));
  });

  test("no storage message promises a feature that does not exist (there is no export yet)", () => {
    const kinds: PersistenceResult[] = ["granted", "denied", "unsupported"];
    for (const kind of kinds) {
      expect(persistenceMessage(kind)).not.toContain("내보내기");
    }
  });

  test("when storage is not guaranteed, the advice is the one that was seen to work: add the app to the home screen", () => {
    expect(persistenceMessage("denied")).toContain("홈 화면");
  });
});
