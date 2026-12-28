import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import { createIndexedDbRepository } from "../../../src/client/storage/indexeddb";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { Repository } from "../../../src/client/storage/repository";
import type { Photo } from "../../../src/shared/domain/photos";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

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
  updatedAt: createdAt,
});
const photo = (id: string, bytes: number[]): Photo => ({
  id,
  mime: "image/jpeg",
  width: 10,
  height: 20,
  bytes: bytes.length,
  data: new Uint8Array(bytes).buffer,
  createdAt: 1,
});
const place = (id: string, name = "서랍"): Place => ({
  id,
  name,
  createdAt: 1,
  updatedAt: 1,
});

for (const factory of factories) {
  describe(`repository contract: ${factory.name}`, () => {
    test("reads back a saved record by id", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", "모나미 볼펜"));
      expect(await repo.getRecord("r1")).toEqual(rec("r1", "모나미 볼펜"));
    });

    test("keeps the update time and the deletion mark of a record and of a place", async () => {
      const repo = await factory.create();
      const record: ItemRecord = { ...rec("r1"), updatedAt: 7, deletedAt: 9 };
      const gone: Place = { ...place("p1"), updatedAt: 8, deletedAt: 10 };
      await repo.putRecord(record);
      await repo.putPlace(gone);
      expect(await repo.getRecord("r1")).toEqual(record);
      expect(await repo.getPlace("p1")).toEqual(gone);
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

    test("saves photos with the batch and reads back the same bytes and details", async () => {
      const repo = await factory.create();
      await repo.saveBatch({
        place: { ...place("p1"), photoId: "ph1" },
        record: { ...rec("r1"), itemPhotoId: "ph2" },
        photos: [photo("ph1", [1, 2, 3]), photo("ph2", [9])],
      });
      expect(await repo.getPhoto("ph1")).toEqual(photo("ph1", [1, 2, 3]));
      expect(await repo.getPhoto("ph2")).toEqual(photo("ph2", [9]));
      expect((await repo.listPhotos()).length).toBe(2);
      expect((await repo.getRecord("r1"))?.itemPhotoId).toBe("ph2");
    });

    test("returns undefined for a photo that does not exist, and an empty photo list at first", async () => {
      const repo = await factory.create();
      expect(await repo.getPhoto("nope")).toBeUndefined();
      expect(await repo.listPhotos()).toEqual([]);
    });

    test("a batch that fails saves nothing: no place, no photo", async () => {
      const repo = await factory.create();
      const broken = { ...rec("r1"), id: undefined } as unknown as ItemRecord;
      await expect(
        repo.saveBatch({
          place: place("p1"),
          record: broken,
          photos: [photo("ph1", [1])],
        }),
      ).rejects.toBeDefined();
      expect(await repo.getPlace("p1")).toBeUndefined();
      expect(await repo.getPhoto("ph1")).toBeUndefined();
    });

    test("a batch can remove photos, saved with the record in one step", async () => {
      const repo = await factory.create();
      await repo.saveBatch({
        place: place("p1"),
        record: rec("r1"),
        photos: [photo("ph1", [1]), photo("ph2", [2])],
      });

      await repo.saveBatch({
        record: { ...rec("r1"), updatedAt: 2 },
        removePhotoIds: ["ph1"],
      });

      expect(await repo.getPhoto("ph1")).toBeUndefined();
      expect((await repo.getRecord("r1"))?.updatedAt).toBe(2);
      // Only the named photo goes.
      expect(await repo.getPhoto("ph2")).toBeDefined();
    });

    test("removing a photo also takes its waiting send off the list", async () => {
      const repo = await factory.create();
      await repo.saveBatch({ photos: [photo("ph1", [1]), photo("ph2", [2])] });

      await repo.saveBatch({ removePhotoIds: ["ph1"] });

      const keys = (await repo.listOutbox()).map((e) => e.key);
      expect(keys).not.toContain("photo:ph1");
      expect(keys).toContain("photo:ph2");
    });

    test("removing a photo that is not stored is not an error", async () => {
      const repo = await factory.create();
      await repo.saveBatch({ photos: [photo("ph1", [1])] });

      await repo.saveBatch({ removePhotoIds: ["nope", ""] });

      expect(await repo.getPhoto("ph1")).toBeDefined();
    });

    test("when a batch fails, a photo it meant to remove is still there", async () => {
      const repo = await factory.create();
      await repo.saveBatch({ photos: [photo("ph1", [1])] });
      const broken = { ...rec("r1"), id: undefined } as unknown as ItemRecord;

      await expect(
        repo.saveBatch({ record: broken, removePhotoIds: ["ph1"] }),
      ).rejects.toBeDefined();

      expect(await repo.getPhoto("ph1")).toBeDefined();
      expect((await repo.listOutbox()).map((e) => e.key)).toContain(
        "photo:ph1",
      );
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
