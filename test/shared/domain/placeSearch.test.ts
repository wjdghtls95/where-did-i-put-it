import { describe, expect, test } from "vitest";
import { searchPlaces } from "../../../src/shared/domain/placeSearch";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

const place = (id: string, name: string, createdAt: number): Place => ({
  id,
  name,
  createdAt,
  updatedAt: createdAt,
});
const rec = (
  id: string,
  name: string,
  placeId: string,
  createdAt: number,
): ItemRecord => ({ id, name, placeId, createdAt, updatedAt: createdAt });

const places = [
  place("p1", "책상 서랍", 1),
  place("p2", "Desk Drawer", 2),
  place("p3", "금고", 3),
];
const records = [
  rec("r1", "볼펜", "p1", 10),
  rec("r2", "여권", "p3", 11),
  rec("r3", "가위", "p1", 12),
];

const names = (found: { place: Place }[]) => found.map((f) => f.place.name);

describe("searchPlaces", () => {
  test("finds places by a part of the name, ignoring case and spacing", () => {
    expect(names(searchPlaces(places, records, "서랍"))).toEqual(["책상 서랍"]);
    expect(names(searchPlaces(places, records, "DESKDRAWER"))).toEqual([
      "Desk Drawer",
    ]);
    expect(names(searchPlaces(places, records, "책상서랍"))).toEqual([
      "책상 서랍",
    ]);
  });

  test("each place comes with only its own records, newest first", () => {
    const found = searchPlaces(places, records, "서랍");
    expect(found[0]?.records.map((r) => r.name)).toEqual(["가위", "볼펜"]);
  });

  test("an empty or blank query returns every place", () => {
    expect(searchPlaces(places, records, "").length).toBe(3);
    expect(searchPlaces(places, records, "   ").length).toBe(3);
  });

  test("returns an empty list when no place matches", () => {
    expect(searchPlaces(places, records, "창고")).toEqual([]);
    expect(searchPlaces([], [], "서랍")).toEqual([]);
  });

  test("a place with nothing in it is still found", () => {
    const found = searchPlaces(places, records, "Desk");
    expect(names(found)).toEqual(["Desk Drawer"]);
    expect(found[0]?.records).toEqual([]);
  });

  test("places come newest first", () => {
    expect(names(searchPlaces(places, records, ""))).toEqual([
      "금고",
      "Desk Drawer",
      "책상 서랍",
    ]);
  });

  test("does not change the lists it is given", () => {
    const placesCopy = structuredClone(places);
    const recordsCopy = structuredClone(records);
    searchPlaces(places, records, "");
    expect(places).toEqual(placesCopy);
    expect(records).toEqual(recordsCopy);
  });

  test("a record whose place is missing never shows up and never breaks the search", () => {
    const lost = [...records, rec("r9", "열쇠", "gone", 20)];
    const found = searchPlaces(places, lost, "");
    const all = found.flatMap((f) => f.records.map((r) => r.name));
    expect(all).not.toContain("열쇠");
    expect(found.length).toBe(3);
  });
});
