import { describe, expect, test } from "vitest";
import {
  placeResultsView,
  searchPlaceholder,
} from "../../../src/client/ui/viewModel";
import type { PlaceFound } from "../../../src/shared/domain/placeSearch";

const found = (
  id: string,
  name: string,
  titles: string[],
  photoId?: string,
): PlaceFound => ({
  place: { id, name, createdAt: 1, updatedAt: 1, ...(photoId && { photoId }) },
  records: titles.map((t, i) => ({
    id: `${id}-${i}`,
    name: t,
    placeId: id,
    createdAt: i,
    updatedAt: i,
  })),
});

describe("placeResultsView", () => {
  test("says no place is saved yet when there are none at all", () => {
    expect(placeResultsView([], 0)).toEqual({
      kind: "empty-store",
      message: "아직 저장한 장소가 없어요.",
    });
  });

  test("says no place was found when places exist but none match", () => {
    expect(placeResultsView([], 2)).toEqual({
      kind: "no-match",
      message: "찾는 장소가 없어요",
    });
  });

  test("shows the place name, its photo id and the names of what is in it", () => {
    const view = placeResultsView(
      [found("p1", "책상 서랍", ["가위", "볼펜"], "ph1")],
      1,
    );
    expect(view).toEqual({
      kind: "list",
      items: [
        {
          id: "p1",
          name: "책상 서랍",
          photoId: "ph1",
          itemTitles: ["가위", "볼펜"],
        },
      ],
    });
  });

  test("a place with nothing in it says so", () => {
    const view = placeResultsView([found("p1", "금고", [])], 1);
    expect(view.kind === "list" && view.items[0]).toMatchObject({
      itemTitles: [],
      note: "아직 넣은 물건이 없어요",
    });
  });

  test("a place with things in it has no such note", () => {
    const view = placeResultsView([found("p1", "금고", ["여권"])], 1);
    expect(view.kind === "list" && view.items[0]?.note).toBeUndefined();
  });
});

describe("searchPlaceholder", () => {
  test("tells what the search box looks for, for each mode", () => {
    expect(searchPlaceholder("item")).toBe("물건 이름으로 찾기");
    expect(searchPlaceholder("place")).toBe("장소 이름으로 찾기");
  });
});
