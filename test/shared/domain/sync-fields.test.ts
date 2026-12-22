import { describe, expect, test } from "vitest";
import { searchPlaces } from "../../../src/shared/domain/placeSearch";
import { createPlace, type Place } from "../../../src/shared/domain/places";
import {
  createRecord,
  type Deps,
  type ItemRecord,
  searchRecords,
} from "../../../src/shared/domain/records";

const deps: Deps = { newId: () => "id-1", now: () => 500 };

const rec = (
  id: string,
  name: string,
  placeId: string,
  createdAt: number,
  extra: Partial<ItemRecord> = {},
): ItemRecord => ({
  id,
  name,
  placeId,
  createdAt,
  updatedAt: createdAt,
  ...extra,
});

const place = (
  id: string,
  name: string,
  createdAt: number,
  extra: Partial<Place> = {},
): Place => ({ id, name, createdAt, updatedAt: createdAt, ...extra });

describe("new items start with an update time and no deletion mark", () => {
  test("a record", () => {
    const result = createRecord({ name: "볼펜", placeId: "p" }, deps);
    expect(result.ok && result.value.createdAt).toBe(500);
    expect(result.ok && result.value.updatedAt).toBe(500);
    expect(result.ok && "deletedAt" in result.value).toBe(false);
  });

  test("a place", () => {
    const result = createPlace({ name: "서랍" }, deps);
    expect(result.ok && result.value.updatedAt).toBe(500);
    expect(result.ok && "deletedAt" in result.value).toBe(false);
  });
});

describe("a deleted record is not found", () => {
  const records = [
    rec("1", "볼펜", "p", 1),
    rec("2", "볼펜 케이스", "p", 2, { deletedAt: 9 }),
    rec("3", "여권", "p", 3),
  ];

  test("when searching by name", () => {
    expect(searchRecords(records, "볼펜").map((r) => r.id)).toEqual(["1"]);
  });

  test("even when the search is empty", () => {
    expect(searchRecords(records, "").map((r) => r.id)).toEqual(["3", "1"]);
  });
});

describe("deleted places and deleted records in the place search", () => {
  const places = [
    place("p1", "서랍", 1),
    place("p2", "금고", 2, { deletedAt: 9 }),
    place("p3", "책상", 3),
  ];
  const records = [
    rec("r1", "볼펜", "p1", 10),
    rec("r2", "가위", "p1", 11, { deletedAt: 12 }),
    rec("r3", "여권", "p2", 13),
    rec("r4", "열쇠", "p3", 14, { deletedAt: 15 }),
  ];

  test("a deleted place is not found", () => {
    expect(searchPlaces(places, records, "").map((f) => f.place.id)).toEqual([
      "p3",
      "p1",
    ]);
    expect(searchPlaces(places, records, "금고")).toEqual([]);
  });

  test("a deleted record is not listed inside its place", () => {
    const found = searchPlaces(places, records, "서랍");
    expect(found[0]?.records.map((r) => r.id)).toEqual(["r1"]);
  });

  test("a place whose records are all deleted shows as empty", () => {
    const found = searchPlaces(places, records, "책상");
    expect(found[0]?.records).toEqual([]);
  });
});

describe("data saved before the update time existed", () => {
  test("is still found, the missing field does not break the search", () => {
    const old = {
      id: "1",
      name: "볼펜",
      placeId: "p",
      createdAt: 1,
    } as ItemRecord;
    expect(searchRecords([old], "볼펜").length).toBe(1);
    const oldPlace = { id: "p", name: "서랍", createdAt: 1 } as Place;
    expect(searchPlaces([oldPlace], [old], "서랍")[0]?.records.length).toBe(1);
  });
});
