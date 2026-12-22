import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import { createIndexedDbRepository } from "../../../src/client/storage/indexeddb";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import {
  type OutboxEntry,
  outboxKey,
  PHOTO_VERSION,
} from "../../../src/client/storage/outbox";
import type { Repository } from "../../../src/client/storage/repository";
import type { Photo } from "../../../src/shared/domain/photos";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

type Factory = {
  name: string;
  create: () => Promise<Repository>;
  reopen?: (first: Repository) => Promise<Repository>;
};

let dbCounter = 0;
const factories: Factory[] = [
  { name: "memory", create: async () => createMemoryRepository() },
  {
    name: "indexeddb",
    create: async () => createIndexedDbRepository(`outbox-db-${++dbCounter}`),
    reopen: async (first) => {
      const dbName = first.name;
      await first.close();
      return createIndexedDbRepository(dbName);
    },
  },
];

const rec = (id: string, updatedAt = 5, placeId = "p1"): ItemRecord => ({
  id,
  name: "볼펜",
  placeId,
  createdAt: 1,
  updatedAt,
});
const place = (id: string, updatedAt = 4): Place => ({
  id,
  name: "서랍",
  createdAt: 1,
  updatedAt,
});
const photo = (id: string): Photo => ({
  id,
  mime: "image/jpeg",
  width: 1,
  height: 1,
  bytes: 1,
  data: new Uint8Array([1]).buffer,
  createdAt: 3,
});

const byKey = (entries: OutboxEntry[]) =>
  [...entries].sort((a, b) => a.key.localeCompare(b.key));

for (const factory of factories) {
  describe(`outbox contract: ${factory.name}`, () => {
    test("an empty store has an empty outbox", async () => {
      const repo = await factory.create();
      expect(await repo.listOutbox()).toEqual([]);
    });

    test("a batch queues its photos, its new place and its record, each as pending with no tries", async () => {
      const repo = await factory.create();
      await repo.saveBatch({
        place: { ...place("p1"), photoId: "ph1" },
        record: { ...rec("r1"), itemPhotoId: "ph2" },
        photos: [photo("ph1"), photo("ph2")],
      });
      expect(byKey(await repo.listOutbox())).toEqual([
        {
          key: "photo:ph1",
          kind: "photo",
          id: "ph1",
          version: PHOTO_VERSION,
          attempts: 0,
          state: "pending",
        },
        {
          key: "photo:ph2",
          kind: "photo",
          id: "ph2",
          version: PHOTO_VERSION,
          attempts: 0,
          state: "pending",
        },
        {
          key: "place:p1",
          kind: "place",
          id: "p1",
          version: 4,
          attempts: 0,
          state: "pending",
        },
        {
          key: "record:r1",
          kind: "record",
          id: "r1",
          version: 5,
          attempts: 0,
          state: "pending",
        },
      ]);
    });

    test("a batch without a record saves its place and photos and queues them", async () => {
      const repo = await factory.create();
      await repo.saveBatch({
        place: { ...place("p1"), photoId: "ph1" },
        photos: [photo("ph1")],
      });
      expect((await repo.getPlace("p1"))?.photoId).toBe("ph1");
      expect((await repo.getPhoto("ph1"))?.id).toBe("ph1");
      expect(byKey(await repo.listOutbox()).map((e) => e.key)).toEqual([
        "photo:ph1",
        "place:p1",
      ]);
    });

    test("an empty batch saves nothing and queues nothing", async () => {
      const repo = await factory.create();
      await repo.saveBatch({});
      expect(await repo.listOutbox()).toEqual([]);
      expect(await repo.listPlaces()).toEqual([]);
    });

    test("a batch without a record still saves nothing if one of its items is broken", async () => {
      const repo = await factory.create();
      const broken = { ...place("p1"), id: undefined } as unknown as ReturnType<
        typeof place
      >;
      await expect(
        repo.saveBatch({ place: broken, photos: [photo("ph1")] }),
      ).rejects.toBeDefined();
      expect(await repo.getPhoto("ph1")).toBeUndefined();
      expect(await repo.listOutbox()).toEqual([]);
    });

    test("a batch that reuses a place queues no place", async () => {
      const repo = await factory.create();
      await repo.saveBatch({ record: rec("r1") });
      expect((await repo.listOutbox()).map((e) => e.key)).toEqual([
        "record:r1",
      ]);
    });

    test("putRecord and putPlace queue too, so nothing that is stored can be forgotten", async () => {
      const repo = await factory.create();
      await repo.putPlace(place("p1"));
      await repo.putRecord(rec("r1"));
      expect(byKey(await repo.listOutbox()).map((e) => e.key)).toEqual([
        "place:p1",
        "record:r1",
      ]);
    });

    test("a photo, a place and a record with the same id are three entries", async () => {
      const repo = await factory.create();
      await repo.saveBatch({
        place: place("x"),
        record: rec("x"),
        photos: [photo("x")],
      });
      expect((await repo.listOutbox()).length).toBe(3);
    });

    test("ids with colons, spaces and non-latin letters make distinct entries", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("a:b"));
      await repo.putRecord(rec("a b"));
      await repo.putRecord(rec("지갑"));
      expect(new Set((await repo.listOutbox()).map((e) => e.key)).size).toBe(3);
      expect(outboxKey("record", "a:b")).toBe("record:a:b");
    });

    test("saving the same record again replaces its entry with a fresh one (no tries, pending, no error)", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", 5));
      await repo.markOutbox("record:r1", 5, {
        attempts: 3,
        state: "blocked",
        lastError: "INVALID_BODY",
      });
      await repo.putRecord(rec("r1", 9));
      expect(await repo.listOutbox()).toEqual([
        {
          key: "record:r1",
          kind: "record",
          id: "r1",
          version: 9,
          attempts: 0,
          state: "pending",
        },
      ]);
    });

    test("a batch that fails queues nothing", async () => {
      const repo = await factory.create();
      const broken = { ...rec("r1"), id: undefined } as unknown as ItemRecord;
      await expect(
        repo.saveBatch({
          place: place("p1"),
          record: broken,
          photos: [photo("ph1")],
        }),
      ).rejects.toBeDefined();
      expect(await repo.listOutbox()).toEqual([]);
    });

    test("removeOutbox removes an entry of the version it is given", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", 5));
      expect(await repo.removeOutbox("record:r1", 5)).toBe(true);
      expect(await repo.listOutbox()).toEqual([]);
    });

    test("removeOutbox leaves an entry that was queued again with a newer version", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", 5));
      await repo.putRecord(rec("r1", 6));
      expect(await repo.removeOutbox("record:r1", 5)).toBe(false);
      expect((await repo.listOutbox())[0]?.version).toBe(6);
    });

    test("removeOutbox says false for a key that is not there", async () => {
      const repo = await factory.create();
      expect(await repo.removeOutbox("record:nope", 1)).toBe(false);
    });

    test("markOutbox changes the tries, state and error of the matching version", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", 5));
      expect(
        await repo.markOutbox("record:r1", 5, {
          attempts: 2,
          state: "pending",
          lastError: "NETWORK",
        }),
      ).toBe(true);
      expect((await repo.listOutbox())[0]).toMatchObject({
        attempts: 2,
        state: "pending",
        lastError: "NETWORK",
      });
    });

    test("markOutbox without an error clears the old error", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", 5));
      await repo.markOutbox("record:r1", 5, {
        attempts: 1,
        state: "pending",
        lastError: "NETWORK",
      });
      await repo.markOutbox("record:r1", 5, { attempts: 0, state: "pending" });
      expect((await repo.listOutbox())[0]?.lastError).toBeUndefined();
    });

    test("markOutbox does nothing to an entry of another version, or to a missing one", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1", 6));
      expect(
        await repo.markOutbox("record:r1", 5, {
          attempts: 9,
          state: "blocked",
        }),
      ).toBe(false);
      expect(
        await repo.markOutbox("record:nope", 1, {
          attempts: 9,
          state: "blocked",
        }),
      ).toBe(false);
      expect((await repo.listOutbox())[0]).toMatchObject({
        attempts: 0,
        state: "pending",
      });
    });

    test("meta values can be stored, replaced and read, and an unknown key is undefined", async () => {
      const repo = await factory.create();
      expect(await repo.getMeta("lastSuccessAt")).toBeUndefined();
      await repo.putMeta("lastSuccessAt", 100);
      await repo.putMeta("lastSuccessAt", 200);
      await repo.putMeta("note", "hello");
      expect(await repo.getMeta("lastSuccessAt")).toBe(200);
      expect(await repo.getMeta("note")).toBe("hello");
    });

    test("the outbox is a copy: changing what listOutbox returned changes nothing stored", async () => {
      const repo = await factory.create();
      await repo.putRecord(rec("r1"));
      const [entry] = await repo.listOutbox();
      if (entry) {
        entry.attempts = 99;
      }
      expect((await repo.listOutbox())[0]?.attempts).toBe(0);
    });

    if (factory.reopen) {
      const reopen = factory.reopen;
      test("the outbox and the meta values are still there after closing and reopening", async () => {
        const first = await factory.create();
        await first.putRecord(rec("r1", 5));
        await first.markOutbox("record:r1", 5, {
          attempts: 2,
          state: "pending",
          lastError: "NETWORK",
        });
        await first.putMeta("lastSuccessAt", 123);
        const second = await reopen(first);
        expect(await second.listOutbox()).toEqual([
          {
            key: "record:r1",
            kind: "record",
            id: "r1",
            version: 5,
            attempts: 2,
            state: "pending",
            lastError: "NETWORK",
          },
        ]);
        expect(await second.getMeta("lastSuccessAt")).toBe(123);
      });
    }
  });
}
