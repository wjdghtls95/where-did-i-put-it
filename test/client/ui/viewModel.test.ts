import { describe, expect, test } from "vitest";
import type { AddRecordError, Found } from "../../../src/client/app/usecases";
import type { StorageErrorKind } from "../../../src/client/storage/errors";
import { errorMessage, storageMessage } from "../../../src/client/ui/messages";
import { canSave, resultsView } from "../../../src/client/ui/viewModel";

const found = (id: string, name: string, placeName?: string): Found => ({
  record: { id, name, placeId: "p", createdAt: 1, updatedAt: 1 },
  place:
    placeName === undefined
      ? undefined
      : { id: "p", name: placeName, createdAt: 1, updatedAt: 1 },
});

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
    "PLACE_PHOTO_REQUIRED",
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

describe("resultsView", () => {
  test("says nothing is stored yet when there are no records at all", () => {
    expect(resultsView([], 0)).toEqual({
      kind: "empty-store",
      message:
        "아직 저장한 물건이 없어요. 아래 “넣기”에서 첫 물건을 넣어 보세요.",
    });
  });

  test("says nothing was found when records exist but none match", () => {
    expect(resultsView([], 3)).toEqual({
      kind: "no-match",
      message: "찾는 물건이 없어요",
    });
  });

  test("shows the item name and the place name for each result", () => {
    const view = resultsView([found("1", "볼펜", "서랍 2번")], 1);
    expect(view).toEqual({
      kind: "list",
      items: [{ id: "1", title: "볼펜", placeLabel: "서랍 2번" }],
    });
  });

  test("a record whose place is missing still shows, as '장소 없음'", () => {
    const view = resultsView([found("1", "볼펜")], 1);
    expect(view.kind === "list" && view.items[0]?.placeLabel).toBe("장소 없음");
  });

  test("shows every record that has the same name, in the given order", () => {
    const view = resultsView(
      [found("b", "볼펜", "책상"), found("a", "볼펜", "서랍")],
      2,
    );
    expect(view.kind === "list" && view.items.map((i) => i.id)).toEqual([
      "b",
      "a",
    ]);
  });
});
