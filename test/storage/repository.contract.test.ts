import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import type { Place } from "../../src/domain/places";
import type { ItemRecord } from "../../src/domain/records";
import { createIndexedDbRepository } from "../../src/storage/indexeddb";
import { createMemoryRepository } from "../../src/storage/memory";
import type { Repository } from "../../src/storage/repository";

type Factory = {
  name: string;
  create: () => Promise<Repository>;
  /** Opens the same stored data again, as after closing and reopening the app. */
  reopen?: (first: Repository) => Promise<Repository>;
};

let dbCounter = 0;
const factories: Factory[] = [
  { name: "memory", create: async () => createMemoryRepository() },
  {
    name: "indexeddb",
    create: async () => createIndexedDbRepository(`test-db-${++dbCounter}`),
    reopen: async (first) => {
      const dbName = first.name;
      await first.close();
      return createIndexedDbRepository(dbName);
    },
  },
];

const rec = (id: string, name = "볼펜", createdAt = 1): ItemRecord => ({
  id,
  name,
  placeId: "place-1",
  createdAt,
});
const place = (id: string, name = "서랍"): Place => ({
  id,
  name,
  createdAt: 1,
});

for (const factory of factories) {
  describe(`repository contract: ${factory.name}`, () => {
    test("reads back a saved record by id", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", "모나미 볼펜"));
      expect(await repo.getRecord("r1")).toEqual(rec("r1", "모나미 볼펜"));
    });

    test("returns empty lists when nothing is stored", async () => {
      const repo = await factory.create();
      expect(await repo.listRecords()).toEqual([]);
      expect(await repo.listPlaces()).toEqual([]);
    });

    test("keeps two records that have the same name", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1"));
      await repo.putRecord(rec("r2"));
      expect((await repo.listRecords()).length).toBe(2);
    });

    test("saving the same id again replaces it and does not add a copy", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", "볼펜"));
      await repo.putRecord(rec("r1", "만년필"));
      const all = await repo.listRecords();
      expect(all.length).toBe(1);
      expect(all[0]?.name).toBe("만년필");
    });

    test("returns undefined, not an error, for an id that does not exist", async () => {
      const repo = await factory.create();
      expect(await repo.getRecord("nope")).toBeUndefined();
      expect(await repo.getPlace("nope")).toBeUndefined();
    });

    test("saves a place and a record together in one batch", async () => {
      const repo = await factory.create();
      await repo.saveBatch({ place: place("p1"), record: rec("r1") });
      expect(await repo.getPlace("p1")).toEqual(place("p1"));
      expect(await repo.getRecord("r1")).toEqual(rec("r1"));
    });

    if (factory.reopen) {
      const reopen = factory.reopen;
      test("data is still there after closing and reopening", async () => {
        const first = await factory.create();
        await first.saveBatch({ place: place("p1"), record: rec("r1") });
        const second = await reopen(first);
        expect(await second.getRecord("r1")).toEqual(rec("r1"));
        expect(await second.getPlace("p1")).toEqual(place("p1"));
      });
    }
  });
}
