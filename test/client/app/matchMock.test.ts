import { describe, expect, test } from "vitest";
import {
  homeView,
  overflow,
  placeView,
  readScreen,
  savedCounts,
} from "../../../src/client/app/browse";
import { shortDate } from "../../../src/client/ui/messages";

const place = { id: "p", name: "선반", createdAt: 1, updatedAt: 1 };
const record = (id: string, createdAt: number) => ({
  id,
  name: id,
  placeId: "p",
  createdAt,
  updatedAt: createdAt,
});

describe("what the screens of the design need", () => {
  test("a listed thing carries when it was saved", () => {
    expect(placeView([place], [record("a", 7)], "p")?.items[0]?.createdAt).toBe(
      7,
    );
  });

  test("the screen of all places can be read back from history", () => {
    expect(readScreen({ screen: "places" })).toEqual({ screen: "places" });
    expect(homeView([place], [], "").kind).toBe("browse");
  });

  test("a short row of things shows all when they fit", () => {
    expect(overflow([1, 2, 3, 4], 4)).toEqual({ shown: [1, 2, 3, 4], rest: 0 });
  });

  test("and gives its last tile to the number of the others when they do not", () => {
    expect(overflow([1, 2, 3, 4, 5], 4)).toEqual({ shown: [1, 2, 3], rest: 2 });
  });

  test("counts what is saved, leaving out what was deleted", () => {
    expect(
      savedCounts(
        [place, { ...place, id: "q", deletedAt: 5 }],
        [record("a", 1), { ...record("b", 2), deletedAt: 3 }],
      ),
    ).toEqual({ things: 1, places: 1 });
  });
});

describe("shortDate", () => {
  const now = new Date(2026, 11, 29).getTime();

  test("is month and day, with the year only for another year", () => {
    expect(shortDate(new Date(2026, 8, 14).getTime(), now)).toBe("9월 14일");
    expect(shortDate(new Date(2025, 4, 21).getTime(), now)).toBe(
      "2025년 5월 21일",
    );
  });
});
