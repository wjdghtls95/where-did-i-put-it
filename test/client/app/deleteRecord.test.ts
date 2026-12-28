import { describe, expect, test } from "vitest";
import { exportBackup } from "../../../src/client/app/backupRestore";
import { createApp } from "../../../src/client/app/usecases";
import { StorageError } from "../../../src/client/storage/errors";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { Repository } from "../../../src/client/storage/repository";
import { sharedConfig } from "../../../src/shared/config";
import type { PhotoInput } from "../../../src/shared/domain/photos";
import type { Deps } from "../../../src/shared/domain/records";

const photo = (): PhotoInput => ({
  data: new Uint8Array([1, 2, 3]).buffer,
  mime: "image/jpeg",
  width: 10,
  height: 10,
});

async function setup(wrap?: (repo: Repository) => Repository) {
  let n = 0;
  let t = 1000;
  const deps: Deps = { newId: () => `id-${++n}`, now: () => ++t };
  const repo = createMemoryRepository();
  const app = createApp(wrap ? wrap(repo) : repo, deps);
  const added = await app.addRecord({
    name: "볼펜",
    placeName: "서랍",
    placePhoto: photo(),
    itemPhoto: photo(),
  });
  if (!added.ok) {
    throw new Error("setup failed");
  }
  return { app, repo, record: added.value, setClock: (v: number) => (t = v) };
}

describe("deleteRecord", () => {
  test("marks the item deleted, so the search no longer finds it", async () => {
    const { app, record } = await setup();

    expect(await app.deleteRecord(record.id)).toEqual({
      ok: true,
      value: expect.objectContaining({ id: record.id }),
    });
    expect(await app.search("볼펜")).toEqual([]);
    expect(await app.search("")).toEqual([]);
  });

  test("keeps the record in the store with a deletion mark and a newer update time", async () => {
    const { app, repo, record } = await setup();

    await app.deleteRecord(record.id);
    const stored = await repo.getRecord(record.id);

    expect(stored?.deletedAt).toBeDefined();
    expect(stored?.updatedAt).toBeGreaterThan(record.updatedAt);
  });

  test("forgets what the item was: the name is replaced and the photo link is gone", async () => {
    const { app, repo, record } = await setup();

    await app.deleteRecord(record.id);
    const stored = await repo.getRecord(record.id);

    expect(stored?.name).toBe(sharedConfig.deleted.placeholderName);
    expect(stored?.name).not.toContain("볼펜");
    expect(stored?.itemPhotoId).toBeUndefined();
    expect(stored?.createdAt).toBe(record.createdAt);
    expect(stored?.placeId).toBe(record.placeId);
  });

  test("the item's own photo is removed from the device, together with its waiting send", async () => {
    const { app, repo, record } = await setup();
    const itemPhotoId = record.itemPhotoId as string;
    expect(await repo.getPhoto(itemPhotoId)).toBeDefined();

    await app.deleteRecord(record.id);

    expect(await repo.getPhoto(itemPhotoId)).toBeUndefined();
    expect((await repo.listOutbox()).map((e) => e.key)).not.toContain(
      `photo:${itemPhotoId}`,
    );
  });

  test("a backup made after the deletion has neither the name nor the photo", async () => {
    const { app, repo, record } = await setup();

    await app.deleteRecord(record.id);
    const file = await exportBackup(repo, { includePhotos: true, now: 5000 });
    const text = JSON.stringify(file);

    expect(text).not.toContain("볼펜");
    expect(file.photos.some((p) => p.id === record.itemPhotoId)).toBe(false);
  });

  test("the update time goes up even when the clock is behind the record", async () => {
    const { app, repo, record, setClock } = await setup();

    setClock(1);
    await app.deleteRecord(record.id);

    expect((await repo.getRecord(record.id))?.updatedAt).toBe(
      record.updatedAt + 1,
    );
  });

  test("queues the change to be sent, as a newer version of the record's entry", async () => {
    const { app, repo, record } = await setup();

    await app.deleteRecord(record.id);
    const entry = (await repo.listOutbox()).find(
      (e) => e.key === `record:${record.id}`,
    );
    const stored = await repo.getRecord(record.id);

    expect(entry?.version).toBe(stored?.updatedAt);
    expect(entry?.state).toBe("pending");
  });

  test("leaves the place and the place's photo alone", async () => {
    const { app, repo, record } = await setup();
    const placesBefore = await repo.listPlaces();
    const placePhotoId = placesBefore.find((p) => p.id === record.placeId)
      ?.photoId as string;

    await app.deleteRecord(record.id);

    expect(await repo.listPlaces()).toEqual(placesBefore);
    expect(await repo.getPhoto(placePhotoId)).toBeDefined();
  });

  test("another item in the same place stays", async () => {
    const { app, record } = await setup();
    await app.addRecord({ name: "가위", placeName: "서랍" });

    await app.deleteRecord(record.id);

    expect((await app.search("")).map((f) => f.record.name)).toEqual(["가위"]);
  });

  test("an unknown item is refused and nothing is queued", async () => {
    const { app, repo } = await setup();
    const queued = (await repo.listOutbox()).length;

    expect(await app.deleteRecord("nope")).toEqual({
      ok: false,
      error: "RECORD_NOT_FOUND",
    });
    expect((await repo.listOutbox()).length).toBe(queued);
  });

  test("an item that is already deleted is refused, and its deletion time does not move", async () => {
    const { app, repo, record } = await setup();
    await app.deleteRecord(record.id);
    const once = await repo.getRecord(record.id);
    const queued = await repo.listOutbox();

    expect(await app.deleteRecord(record.id)).toEqual({
      ok: false,
      error: "RECORD_NOT_FOUND",
    });
    expect(await repo.getRecord(record.id)).toEqual(once);
    expect(await repo.listOutbox()).toEqual(queued);
  });

  test("an empty id is refused", async () => {
    const { app } = await setup();

    expect(await app.deleteRecord("")).toEqual({
      ok: false,
      error: "RECORD_NOT_FOUND",
    });
  });

  test("when the store fails, the error reaches the caller and the item, its name and its photo are unchanged", async () => {
    // The store works while the item is added, then starts refusing.
    let failing = false;
    const { app, repo, record } = await setup((inner) => ({
      ...inner,
      saveBatch: async (batch) => {
        if (failing) {
          throw new StorageError("QUOTA");
        }
        return inner.saveBatch(batch);
      },
    }));
    failing = true;

    await expect(app.deleteRecord(record.id)).rejects.toBeInstanceOf(
      StorageError,
    );
    const stored = await repo.getRecord(record.id);

    expect(stored?.deletedAt).toBeUndefined();
    expect(stored?.name).toBe("볼펜");
    expect(await repo.getPhoto(record.itemPhotoId as string)).toBeDefined();
  });
});
