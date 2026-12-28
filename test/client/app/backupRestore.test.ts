import { describe, expect, test } from "vitest";
import {
  exportBackup,
  importBackup,
} from "../../../src/client/app/backupRestore";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { Backup } from "../../../src/shared/backup/format";
import type { Photo } from "../../../src/shared/domain/photos";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

/** Small fixtures: every field a stored item has, so a test changes only what it is about. */
const place = (id: string, over: Partial<Place> = {}): Place => ({
  id,
  name: `장소 ${id}`,
  createdAt: 100,
  updatedAt: 100,
  ...over,
});

const record = (
  id: string,
  placeId: string,
  over: Partial<ItemRecord> = {},
): ItemRecord => ({
  id,
  name: `물건 ${id}`,
  placeId,
  createdAt: 100,
  updatedAt: 100,
  ...over,
});

const photo = (id: string, byte = 1): Photo => ({
  id,
  mime: "image/jpeg",
  width: 10,
  height: 10,
  bytes: 1,
  data: new Uint8Array([byte]).buffer,
  createdAt: 100,
});

const backupOf = (over: Partial<Backup> = {}): Backup => ({
  createdAt: 1000,
  includesPhotos: true,
  places: [],
  records: [],
  photos: [],
  ...over,
});

describe("exportBackup", () => {
  test("reads everything stored, deleted items included, and builds the file", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      place: place("p1", { photoId: "ph1" }),
      record: record("r1", "p1", { deletedAt: 150 }),
      photos: [photo("ph1")],
    });

    const file = await exportBackup(repo, { includePhotos: true, now: 2000 });

    expect(file.createdAt).toBe(2000);
    expect(file.places.map((p) => p.id)).toEqual(["p1"]);
    expect(file.records.map((r) => r.id)).toEqual(["r1"]);
    expect(file.records[0]?.deletedAt).toBe(150);
    expect(file.photos.map((p) => p.id)).toEqual(["ph1"]);
  });

  test("leaves photos and photo links out when asked", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      place: place("p1", { photoId: "ph1" }),
      photos: [photo("ph1")],
    });

    const file = await exportBackup(repo, { includePhotos: false, now: 2000 });

    expect(file.photos).toEqual([]);
    expect(file.places[0]?.photoId).toBeUndefined();
  });

  test("does not read the stored photos at all when they are left out", async () => {
    const repo = createMemoryRepository();
    let photoReads = 0;
    const listPhotos = repo.listPhotos.bind(repo);
    repo.listPhotos = async () => {
      photoReads += 1;

      return listPhotos();
    };

    await exportBackup(repo, { includePhotos: false, now: 2000 });

    expect(photoReads).toBe(0);
  });

  test("reads the stored photos when they are included", async () => {
    const repo = createMemoryRepository();
    let photoReads = 0;
    const listPhotos = repo.listPhotos.bind(repo);
    repo.listPhotos = async () => {
      photoReads += 1;

      return listPhotos();
    };

    await exportBackup(repo, { includePhotos: true, now: 2000 });

    expect(photoReads).toBe(1);
  });

  test("an empty store gives an empty but valid file", async () => {
    const repo = createMemoryRepository();

    const file = await exportBackup(repo, { includePhotos: true, now: 5 });

    expect([file.places, file.records, file.photos]).toEqual([[], [], []]);
  });
});

describe("importBackup into an empty store", () => {
  test("adds every place, record and photo and queues them to be sent", async () => {
    const repo = createMemoryRepository();
    const backup = backupOf({
      places: [place("p1", { photoId: "ph1" })],
      records: [record("r1", "p1")],
      photos: [photo("ph1")],
    });

    const summary = await importBackup(repo, backup);

    expect(summary).toEqual({
      places: 1,
      records: 1,
      photos: 1,
      skippedRecords: 0,
    });
    expect((await repo.listPlaces()).length).toBe(1);
    expect((await repo.listRecords()).length).toBe(1);
    expect((await repo.getPhoto("ph1"))?.bytes).toBe(1);
    expect((await repo.listOutbox()).map((e) => e.key).sort()).toEqual([
      "photo:ph1",
      "place:p1",
      "record:r1",
    ]);
  });

  test("keeps the update time of what it adds, so the server can order it", async () => {
    const repo = createMemoryRepository();

    await importBackup(
      repo,
      backupOf({ places: [place("p1", { updatedAt: 777 })] }),
    );

    expect((await repo.getPlace("p1"))?.updatedAt).toBe(777);
  });

  test("an empty backup changes nothing", async () => {
    const repo = createMemoryRepository();

    const summary = await importBackup(repo, backupOf());

    expect(summary).toEqual({
      places: 0,
      records: 0,
      photos: 0,
      skippedRecords: 0,
    });
    expect(await repo.listOutbox()).toEqual([]);
  });
});

describe("importBackup merging with what is already stored", () => {
  test("a newer copy in the file replaces the stored one", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace(place("p1", { name: "옛 이름", updatedAt: 100 }));

    const summary = await importBackup(
      repo,
      backupOf({ places: [place("p1", { name: "새 이름", updatedAt: 200 })] }),
    );

    expect((await repo.getPlace("p1"))?.name).toBe("새 이름");
    expect(summary.places).toBe(1);
  });

  test("an older copy in the file leaves the stored one alone", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace(place("p1", { name: "최신", updatedAt: 300 }));

    const summary = await importBackup(
      repo,
      backupOf({ places: [place("p1", { name: "옛것", updatedAt: 200 })] }),
    );

    expect((await repo.getPlace("p1"))?.name).toBe("최신");
    expect(summary.places).toBe(0);
  });

  test("a copy with the same update time leaves the stored one alone", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace(place("p1", { name: "저장된 것", updatedAt: 200 }));

    await importBackup(
      repo,
      backupOf({
        places: [place("p1", { name: "파일의 것", updatedAt: 200 })],
      }),
    );

    expect((await repo.getPlace("p1"))?.name).toBe("저장된 것");
  });

  test("a deletion in the file wins over an older live copy", async () => {
    const repo = createMemoryRepository();
    await repo.putRecord(record("r1", "p1", { updatedAt: 100 }));

    await importBackup(
      repo,
      backupOf({
        places: [place("p1")],
        records: [record("r1", "p1", { updatedAt: 200, deletedAt: 200 })],
      }),
    );

    expect((await repo.getRecord("r1"))?.deletedAt).toBe(200);
  });

  test("a live copy in the file does not bring back a newer deletion", async () => {
    const repo = createMemoryRepository();
    await repo.putRecord(
      record("r1", "p1", { updatedAt: 300, deletedAt: 300 }),
    );

    await importBackup(
      repo,
      backupOf({
        places: [place("p1")],
        records: [record("r1", "p1", { updatedAt: 200 })],
      }),
    );

    expect((await repo.getRecord("r1"))?.deletedAt).toBe(300);
  });

  test("a photo that is already stored is kept as it is and not queued again", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({ photos: [photo("ph1", 9)] });
    const queuedBefore = (await repo.listOutbox()).length;

    const summary = await importBackup(
      repo,
      backupOf({ photos: [photo("ph1", 1)] }),
    );

    expect(summary.photos).toBe(0);
    expect(
      new Uint8Array(
        (await repo.getPhoto("ph1"))?.data ?? new ArrayBuffer(0),
      )[0],
    ).toBe(9);
    expect((await repo.listOutbox()).length).toBe(queuedBefore);
  });

  test("importing the same backup twice changes nothing the second time", async () => {
    const repo = createMemoryRepository();
    const backup = backupOf({
      places: [place("p1", { photoId: "ph1" })],
      records: [record("r1", "p1")],
      photos: [photo("ph1")],
    });
    await importBackup(repo, backup);

    const second = await importBackup(repo, backup);

    expect(second).toEqual({
      places: 0,
      records: 0,
      photos: 0,
      skippedRecords: 0,
    });
  });
});

describe("importBackup with items that cannot be placed", () => {
  test("a record whose place is nowhere is skipped and counted", async () => {
    const repo = createMemoryRepository();

    const summary = await importBackup(
      repo,
      backupOf({ records: [record("r1", "missing")] }),
    );

    expect(summary.skippedRecords).toBe(1);
    expect(summary.records).toBe(0);
    expect(await repo.getRecord("r1")).toBeUndefined();
  });

  test("a record whose place is already stored (not in the file) is added", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace(place("p1"));

    const summary = await importBackup(
      repo,
      backupOf({ records: [record("r1", "p1")] }),
    );

    expect(summary.records).toBe(1);
    expect(summary.skippedRecords).toBe(0);
  });

  test("a record whose place was deleted is still added, so the deletion stays consistent", async () => {
    const repo = createMemoryRepository();

    const summary = await importBackup(
      repo,
      backupOf({
        places: [place("p1", { deletedAt: 150, updatedAt: 150 })],
        records: [record("r1", "p1")],
      }),
    );

    expect(summary.records).toBe(1);
  });

  test("a photo link to a photo that is nowhere is removed, not left dangling", async () => {
    const repo = createMemoryRepository();

    await importBackup(
      repo,
      backupOf({ places: [place("p1", { photoId: "gone" })] }),
    );

    expect((await repo.getPlace("p1"))?.photoId).toBeUndefined();
  });

  test("a photo link to a photo that is already stored is kept", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({ photos: [photo("ph1")] });

    await importBackup(
      repo,
      backupOf({ places: [place("p1", { photoId: "ph1" })] }),
    );

    expect((await repo.getPlace("p1"))?.photoId).toBe("ph1");
  });

  test("an item photo link to a missing photo is removed too", async () => {
    const repo = createMemoryRepository();

    await importBackup(
      repo,
      backupOf({
        places: [place("p1")],
        records: [record("r1", "p1", { itemPhotoId: "gone" })],
      }),
    );

    expect((await repo.getRecord("r1"))?.itemPhotoId).toBeUndefined();
  });
});

describe("a backup made without photos", () => {
  test("restoring it keeps the photos the device already has", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      place: place("p1", { photoId: "ph1", updatedAt: 100 }),
      photos: [photo("ph1")],
    });

    // The file's copy is newer but has no photo link (the photos were left out).
    await importBackup(
      repo,
      backupOf({
        includesPhotos: false,
        places: [place("p1", { updatedAt: 200 })],
      }),
    );

    expect((await repo.getPlace("p1"))?.photoId).toBe("ph1");
  });

  test("restoring it keeps the item photo the device already has", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      record: record("r1", "p1", { itemPhotoId: "ph1", updatedAt: 100 }),
      photos: [photo("ph1")],
    });
    await repo.putPlace(place("p1"));

    await importBackup(
      repo,
      backupOf({
        includesPhotos: false,
        records: [record("r1", "p1", { updatedAt: 200 })],
      }),
    );

    expect((await repo.getRecord("r1"))?.itemPhotoId).toBe("ph1");
  });
});

describe("a backup made with photos", () => {
  test("a newer place without a photo link does not keep the stored link", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      place: place("p1", { photoId: "ph1", updatedAt: 100 }),
      photos: [photo("ph1")],
    });

    await importBackup(
      repo,
      backupOf({
        includesPhotos: true,
        places: [place("p1", { updatedAt: 200 })],
      }),
    );

    expect((await repo.getPlace("p1"))?.photoId).toBeUndefined();
  });

  test("a newer record without an item photo link does not keep the stored link", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace(place("p1"));
    await repo.saveBatch({
      record: record("r1", "p1", { itemPhotoId: "ph1", updatedAt: 100 }),
      photos: [photo("ph1")],
    });

    await importBackup(
      repo,
      backupOf({
        includesPhotos: true,
        records: [record("r1", "p1", { updatedAt: 200 })],
      }),
    );

    expect((await repo.getRecord("r1"))?.itemPhotoId).toBeUndefined();
  });
});

describe("importBackup and photos nothing points at", () => {
  const stored = async (repo: ReturnType<typeof createMemoryRepository>) =>
    (await repo.listPhotos()).map((p) => p.id).sort();

  test("the photo of an item deleted since the file was made is not stored again or queued", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      place: place("p1"),
      record: record("r1", "p1", { updatedAt: 300, deletedAt: 300 }),
    });
    const queued = (await repo.listOutbox()).length;

    const summary = await importBackup(
      repo,
      backupOf({
        places: [place("p1")],
        records: [record("r1", "p1", { itemPhotoId: "ph1" })],
        photos: [photo("ph1")],
      }),
    );

    expect(await stored(repo)).toEqual([]);
    expect(summary.photos).toBe(0);
    expect((await repo.listOutbox()).length).toBe(queued);
  });

  test("the photo of a place or item that is not written is not stored either", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({ place: place("p1", { updatedAt: 500 }) });

    await importBackup(
      repo,
      backupOf({
        places: [place("p1", { photoId: "old-place" })],
        records: [record("r1", "nowhere", { itemPhotoId: "lost" })],
        photos: [photo("old-place"), photo("lost"), photo("alone")],
      }),
    );

    expect(await stored(repo)).toEqual([]);
  });

  test("a photo a stored item still points at comes back when the device lost it", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      place: place("p1", { photoId: "ph-place" }),
      record: record("r1", "p1", { itemPhotoId: "ph-item" }),
    });

    await importBackup(
      repo,
      backupOf({
        places: [place("p1", { photoId: "ph-place" })],
        records: [record("r1", "p1", { itemPhotoId: "ph-item" })],
        photos: [photo("ph-place"), photo("ph-item")],
      }),
    );

    expect(await stored(repo)).toEqual(["ph-item", "ph-place"]);
  });
});
