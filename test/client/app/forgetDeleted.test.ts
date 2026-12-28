import { describe, expect, test } from "vitest";
import {
  exportBackup,
  importBackup,
} from "../../../src/client/app/backupRestore";
import { createApp } from "../../../src/client/app/usecases";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import { parseBackup } from "../../../src/shared/backup/parse";
import { sharedConfig } from "../../../src/shared/config";
import type { Photo } from "../../../src/shared/domain/photos";
import type { Deps, ItemRecord } from "../../../src/shared/domain/records";

const photo = (id: string): Photo => ({
  id,
  mime: "image/jpeg",
  width: 10,
  height: 10,
  bytes: 3,
  data: new Uint8Array([1, 2, 3]).buffer,
  createdAt: 1,
});

/** A device that holds items deleted by an older version: marked deleted, but name and photo kept. */
async function oldDevice() {
  let n = 0;
  let t = 1000;
  const deps: Deps = { newId: () => `id-${++n}`, now: () => ++t };
  const repo = createMemoryRepository();
  const app = createApp(repo, deps);
  const base: ItemRecord = {
    id: "r1",
    name: "여권",
    placeId: "p1",
    itemPhotoId: "ph-old",
    createdAt: 1,
    updatedAt: 1,
  };

  await repo.saveBatch({
    place: { id: "p1", name: "서랍", createdAt: 1, updatedAt: 1 },
    record: { ...base, deletedAt: 5, updatedAt: 5 },
    photos: [photo("ph-old")],
  });
  await repo.putRecord({
    ...base,
    id: "r2",
    name: "가위",
    itemPhotoId: undefined,
  } as ItemRecord);

  return { app, repo };
}

describe("forgetDeleted", () => {
  test("scrubs an item that an older version deleted, and removes its photo", async () => {
    const { app, repo } = await oldDevice();

    expect(await app.forgetDeleted()).toBe(1);
    const stored = await repo.getRecord("r1");

    expect(stored?.name).toBe(sharedConfig.deleted.placeholderName);
    expect(stored?.itemPhotoId).toBeUndefined();
    expect(stored?.deletedAt).toBe(5);
    expect(await repo.getPhoto("ph-old")).toBeUndefined();
  });

  test("the update time goes up, so a server that has the old name takes the new one", async () => {
    const { app, repo } = await oldDevice();

    await app.forgetDeleted();

    expect((await repo.getRecord("r1"))?.updatedAt).toBeGreaterThan(5);
    expect((await repo.listOutbox()).map((e) => e.key)).toContain("record:r1");
  });

  test("an item that is still live is never touched", async () => {
    const { app, repo } = await oldDevice();
    const before = await repo.getRecord("r2");

    await app.forgetDeleted();

    expect(await repo.getRecord("r2")).toEqual(before);
  });

  test("a second run changes nothing and queues nothing", async () => {
    const { app, repo } = await oldDevice();
    await app.forgetDeleted();
    const once = await repo.getRecord("r1");
    const queued = await repo.listOutbox();

    expect(await app.forgetDeleted()).toBe(0);
    expect(await repo.getRecord("r1")).toEqual(once);
    expect(await repo.listOutbox()).toEqual(queued);
  });

  test("with nothing deleted it does nothing", async () => {
    const repo = createMemoryRepository();
    const app = createApp(repo, { newId: () => "x", now: () => 1 });

    expect(await app.forgetDeleted()).toBe(0);
    expect(await repo.listOutbox()).toEqual([]);
  });

  test("a deleted item that has a placeholder name but still a photo link is cleaned too", async () => {
    const { app, repo } = await oldDevice();
    const record = (await repo.getRecord("r1")) as ItemRecord;
    await repo.putRecord({
      ...record,
      name: sharedConfig.deleted.placeholderName,
    });

    expect(await app.forgetDeleted()).toBe(1);
    expect((await repo.getRecord("r1"))?.itemPhotoId).toBeUndefined();
  });
});

describe("a backup file made before the deletion", () => {
  test("does not bring the item back on the same device: the deletion is newer", async () => {
    const { app, repo } = await oldDevice();
    const before = await exportBackup(repo, { includePhotos: false, now: 1 });

    await app.deleteRecord("r2");
    const parsed = parseBackup(JSON.stringify(before));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
    await importBackup(repo, parsed.value);

    const r2 = await repo.getRecord("r2");
    expect(r2?.deletedAt).toBeDefined();
    expect(r2?.name).toBe(sharedConfig.deleted.placeholderName);
  });
});
