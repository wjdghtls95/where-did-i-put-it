import { describe, expect, test } from "vitest";
import { createApp } from "../../../src/client/app/usecases";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

const deps = { newId: () => "x", now: () => 1 };

const place = (
  id: string,
  name: string,
  createdAt: number,
  extra = {},
): Place => ({
  id,
  name,
  createdAt,
  updatedAt: createdAt,
  ...extra,
});
const rec = (
  id: string,
  placeId: string,
  createdAt: number,
  extra = {},
): ItemRecord => ({
  id,
  name: "물건",
  placeId,
  createdAt,
  updatedAt: createdAt,
  ...extra,
});

async function setup(places: Place[], records: ItemRecord[]) {
  const repo = createMemoryRepository();
  for (const p of places) {
    await repo.putPlace(p);
  }
  for (const r of records) {
    await repo.putRecord(r);
  }
  return createApp(repo, deps);
}

const names = (found: Place[]) => found.map((p) => p.name);

describe("recentPlaces", () => {
  test("puts the place where something was last put first", async () => {
    const app = await setup(
      [place("a", "서랍", 1), place("b", "금고", 2), place("c", "선반", 3)],
      [rec("r1", "a", 10), rec("r2", "b", 20), rec("r3", "a", 30)],
    );
    expect(names(await app.recentPlaces(10))).toEqual(["서랍", "금고", "선반"]);
  });

  test("a place that has no records is ordered by when it was made", async () => {
    const app = await setup(
      [place("a", "오래된 곳", 1), place("b", "새로운 곳", 9)],
      [],
    );
    expect(names(await app.recentPlaces(10))).toEqual([
      "새로운 곳",
      "오래된 곳",
    ]);
  });

  test("a deleted place is never offered", async () => {
    const app = await setup(
      [place("a", "서랍", 1, { deletedAt: 5 }), place("b", "금고", 2)],
      [rec("r1", "a", 10)],
    );
    expect(names(await app.recentPlaces(10))).toEqual(["금고"]);
  });

  test("a deleted record does not make its place look recently used", async () => {
    const app = await setup(
      [place("a", "서랍", 1), place("b", "금고", 2)],
      [rec("r1", "a", 100, { deletedAt: 101 }), rec("r2", "b", 50)],
    );
    expect(names(await app.recentPlaces(10))).toEqual(["금고", "서랍"]);
  });

  test("gives at most the number asked for, and nothing for zero or a negative number", async () => {
    const app = await setup(
      [place("a", "가", 1), place("b", "나", 2), place("c", "다", 3)],
      [],
    );
    expect(await app.recentPlaces(2)).toHaveLength(2);
    expect(await app.recentPlaces(0)).toEqual([]);
    expect(await app.recentPlaces(-3)).toEqual([]);
  });

  test("with nothing saved there is nothing to offer", async () => {
    const app = await setup([], []);
    expect(await app.recentPlaces(5)).toEqual([]);
  });

  test("places used at the same moment come in name order, so the list does not jump around", async () => {
    const app = await setup(
      [place("a", "나", 1), place("b", "가", 1), place("c", "다", 1)],
      [rec("r1", "a", 7), rec("r2", "b", 7), rec("r3", "c", 7)],
    );
    expect(names(await app.recentPlaces(10))).toEqual(["가", "나", "다"]);
  });

  test("a record that points at a place that does not exist is ignored", async () => {
    const app = await setup([place("a", "서랍", 1)], [rec("r1", "ghost", 99)]);
    expect(names(await app.recentPlaces(10))).toEqual(["서랍"]);
  });

  test("a thousand places still give only the few asked for", async () => {
    const many = Array.from({ length: 1000 }, (_, i) =>
      place(`p${i}`, `장소${i}`, i),
    );
    const app = await setup(many, []);
    const found = await app.recentPlaces(6);
    expect(found).toHaveLength(6);
    expect(found[0]?.name).toBe("장소999");
  });
});
