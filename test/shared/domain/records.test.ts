import { describe, expect, test } from "vitest";
import {
  createRecord,
  type Deps,
  type ItemRecord,
  normalizeName,
  searchRecords,
} from "../../../src/shared/domain/records";

function makeDeps(): Deps {
  let n = 0;
  let t = 1000;
  return {
    newId: () => `id-${++n}`,
    now: () => ++t,
  };
}

function rec(id: string, name: string, createdAt: number): ItemRecord {
  return { id, name, placeId: "place-1", createdAt, updatedAt: createdAt };
}

function names(records: readonly ItemRecord[]): string[] {
  return records.map((r) => r.name);
}

describe("normalizeName", () => {
  test("trims the ends and collapses runs of whitespace into one space", () => {
    expect(normalizeName("  볼펜  ")).toEqual({ ok: true, value: "볼펜" });
    expect(normalizeName("모나미   볼펜")).toEqual({
      ok: true,
      value: "모나미 볼펜",
    });
    expect(normalizeName("a\t\nb")).toEqual({ ok: true, value: "a b" });
  });

  test("rejects an empty or whitespace-only name", () => {
    expect(normalizeName("")).toEqual({ ok: false, error: "EMPTY" });
    expect(normalizeName("   ")).toEqual({ ok: false, error: "EMPTY" });
    expect(normalizeName("\n\t")).toEqual({ ok: false, error: "EMPTY" });
  });

  test("rejects a name longer than 100 characters but accepts exactly 100", () => {
    expect(normalizeName("a".repeat(100)).ok).toBe(true);
    expect(normalizeName("a".repeat(101))).toEqual({
      ok: false,
      error: "TOO_LONG",
    });
  });

  test("counts an emoji as one character", () => {
    expect(normalizeName("😀".repeat(100)).ok).toBe(true);
    expect(normalizeName("😀".repeat(101))).toEqual({
      ok: false,
      error: "TOO_LONG",
    });
  });

  test("keeps Hangul, English, digits, emoji and symbols as typed, including case", () => {
    const mixed = "Moleskine 노트 #2 ✨ (A5) PEN";
    expect(normalizeName(mixed)).toEqual({ ok: true, value: mixed });
  });
});

describe("createRecord", () => {
  test("stores the normalized name, a generated id and the creation time", () => {
    const result = createRecord(
      { name: "  모나미   볼펜 ", placeId: "drawer-2" },
      makeDeps(),
    );
    expect(result).toEqual({
      ok: true,
      value: {
        id: "id-1",
        name: "모나미 볼펜",
        placeId: "drawer-2",
        createdAt: 1001,
        updatedAt: 1001,
      },
    });
  });

  test("allows the same name twice, each with its own id", () => {
    const deps = makeDeps();
    const a = createRecord({ name: "볼펜", placeId: "drawer-2" }, deps);
    const b = createRecord({ name: "볼펜", placeId: "desk" }, deps);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.value.name).toBe(b.value.name);
      expect(a.value.id).not.toBe(b.value.id);
    }
  });

  test("rejects a record without a place", () => {
    expect(createRecord({ name: "볼펜", placeId: "" }, makeDeps())).toEqual({
      ok: false,
      error: "PLACE_REQUIRED",
    });
    expect(createRecord({ name: "볼펜", placeId: "   " }, makeDeps())).toEqual({
      ok: false,
      error: "PLACE_REQUIRED",
    });
  });

  test("allows a record without an item photo", () => {
    const result = createRecord({ name: "여권", placeId: "safe" }, makeDeps());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.itemPhotoId).toBeUndefined();
    }
  });

  test("keeps the item photo id when one is given", () => {
    const result = createRecord(
      { name: "볼펜", placeId: "p", itemPhotoId: "photo-9" },
      makeDeps(),
    );
    expect(result.ok && result.value.itemPhotoId).toBe("photo-9");
  });

  test("passes the name error through when the name is invalid", () => {
    expect(createRecord({ name: "  ", placeId: "p" }, makeDeps())).toEqual({
      ok: false,
      error: "EMPTY",
    });
  });
});

describe("searchRecords", () => {
  const all = [
    rec("1", "모나미 볼펜", 1),
    rec("2", "연필", 2),
    rec("3", "PEN case", 3),
    rec("4", "볼펜", 4),
  ];

  test("finds records by a part of the name", () => {
    expect(names(searchRecords(all, "모나미"))).toEqual(["모나미 볼펜"]);
  });

  test("ignores letter case", () => {
    expect(names(searchRecords(all, "pen"))).toEqual(["PEN case"]);
    expect(names(searchRecords(all, "PEN"))).toEqual(["PEN case"]);
  });

  test("ignores whitespace differences in the query and in the name", () => {
    expect(names(searchRecords(all, "모나미볼펜"))).toEqual(["모나미 볼펜"]);
    const joined = [rec("5", "모나미볼펜", 5)];
    expect(names(searchRecords(joined, "모나미 볼펜"))).toEqual(["모나미볼펜"]);
  });

  test("returns every record that has the same name", () => {
    const same = [
      rec("a", "볼펜", 1),
      rec("b", "볼펜", 2),
      rec("c", "연필", 3),
    ];
    expect(searchRecords(same, "볼펜").map((r) => r.id)).toEqual(["b", "a"]);
  });

  test("returns an empty list, not an error, when nothing matches", () => {
    expect(searchRecords(all, "만년필")).toEqual([]);
    expect(searchRecords([], "볼펜")).toEqual([]);
  });

  test("returns every record newest first when the query is empty or whitespace", () => {
    expect(names(searchRecords(all, ""))).toEqual([
      "볼펜",
      "PEN case",
      "연필",
      "모나미 볼펜",
    ]);
    expect(names(searchRecords(all, "   "))).toEqual([
      "볼펜",
      "PEN case",
      "연필",
      "모나미 볼펜",
    ]);
  });

  test("returns matches newest first", () => {
    expect(names(searchRecords(all, "볼펜"))).toEqual(["볼펜", "모나미 볼펜"]);
  });

  test("does not modify the list it was given", () => {
    const input = [rec("1", "a", 1), rec("2", "b", 2)];
    const copy = [...input];
    searchRecords(input, "");
    expect(input).toEqual(copy);
  });
});
