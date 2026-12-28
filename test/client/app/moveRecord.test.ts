import { describe, expect, test } from "vitest";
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

describe("moveRecord", () => {
  test("puts the item in a place that is already saved, and the search shows the new place", async () => {
    const { app, repo, record } = await setup();
    await app.addRecord({ name: "가위", placeName: "책상" });
    const desk = (await repo.listPlaces()).find((p) => p.name === "책상");

    const result = await app.moveRecord(record.id, "책상");

    expect(result.ok).toBe(true);
    expect((await repo.getRecord(record.id))?.placeId).toBe(desk?.id);
    expect((await app.search("볼펜"))[0]?.place?.name).toBe("책상");
    // No second "책상" is made.
    expect(
      (await repo.listPlaces()).filter((p) => p.name === "책상").length,
    ).toBe(1);
  });

  test("a place name written with other spacing or case is the same place", async () => {
    const { app, repo, record } = await setup();
    await app.addRecord({ name: "가위", placeName: "서랍 2번" });

    await app.moveRecord(record.id, "  서랍2번 ");

    const places = (await repo.listPlaces()).filter((p) =>
      p.name.includes("서랍"),
    );
    expect(places.length).toBe(2);
    expect((await repo.getRecord(record.id))?.placeId).toBe(
      places.find((p) => p.name === "서랍 2번")?.id,
    );
  });

  test("a new place name makes a new place, without a photo, saved with the item in one step", async () => {
    const { app, repo, record } = await setup();

    const result = await app.moveRecord(record.id, "베란다 창고");
    const place = (await repo.listPlaces()).find(
      (p) => p.name === "베란다 창고",
    );

    expect(result.ok).toBe(true);
    expect(place).toBeDefined();
    expect(place?.photoId).toBeUndefined();
    expect((await repo.getRecord(record.id))?.placeId).toBe(place?.id);
    expect((await repo.listOutbox()).map((e) => e.key)).toEqual(
      expect.arrayContaining([`place:${place?.id}`, `record:${record.id}`]),
    );
  });

  test("the update time goes up, even when the clock is behind, and the change is queued as that version", async () => {
    const { app, repo, record, setClock } = await setup();

    setClock(1);
    await app.moveRecord(record.id, "책상");
    const stored = await repo.getRecord(record.id);
    const entry = (await repo.listOutbox()).find(
      (e) => e.key === `record:${record.id}`,
    );

    expect(stored?.updatedAt).toBe(record.updatedAt + 1);
    expect(entry?.version).toBe(stored?.updatedAt);
  });

  test("keeps the name, the item photo and the creation time", async () => {
    const { app, repo, record } = await setup();

    await app.moveRecord(record.id, "책상");
    const stored = await repo.getRecord(record.id);

    expect(stored?.name).toBe(record.name);
    expect(stored?.itemPhotoId).toBe(record.itemPhotoId);
    expect(stored?.createdAt).toBe(record.createdAt);
    expect(stored?.deletedAt).toBeUndefined();
  });

  test("the old place and its photo stay as they were", async () => {
    const { app, repo, record } = await setup();
    const before = await repo.listPlaces();
    const photosBefore = await repo.listPhotos();

    await app.moveRecord(record.id, "책상");

    const old = (await repo.listPlaces()).find((p) => p.id === record.placeId);
    expect(old).toEqual(before.find((p) => p.id === record.placeId));
    expect(await repo.listPhotos()).toEqual(photosBefore);
  });

  test("a deleted place of the same name is not reused: a new place is made", async () => {
    const { app, repo, record } = await setup();
    const added = await app.addRecord({ name: "가위", placeName: "책상" });
    if (!added.ok) {
      throw new Error("setup failed");
    }
    const desk = await repo.getPlace(added.value.placeId);
    await repo.putPlace({
      ...(desk as NonNullable<typeof desk>),
      deletedAt: 5,
    });

    await app.moveRecord(record.id, "책상");

    expect((await repo.getRecord(record.id))?.placeId).not.toBe(desk?.id);
  });

  test("moving to the place it is already in is refused and queues nothing", async () => {
    const { app, repo, record } = await setup();
    const queued = await repo.listOutbox();
    const stored = await repo.getRecord(record.id);

    expect(await app.moveRecord(record.id, " 서랍 ")).toEqual({
      ok: false,
      error: "SAME_PLACE",
    });
    expect(await repo.getRecord(record.id)).toEqual(stored);
    expect(await repo.listOutbox()).toEqual(queued);
  });

  test("an empty or blank place name is refused", async () => {
    const { app, repo, record } = await setup();
    const stored = await repo.getRecord(record.id);

    for (const name of ["", "   ", "\n\t"]) {
      expect(await app.moveRecord(record.id, name)).toEqual({
        ok: false,
        error: "PLACE_REQUIRED",
      });
    }
    expect(await repo.getRecord(record.id)).toEqual(stored);
  });

  test("a place name that is too long is refused and nothing is saved", async () => {
    const { app, repo, record } = await setup();
    const places = await repo.listPlaces();
    const long = "가".repeat(sharedConfig.limits.nameMaxLength + 1);

    expect(await app.moveRecord(record.id, long)).toEqual({
      ok: false,
      error: "PLACE_NAME_TOO_LONG",
    });
    expect(await repo.listPlaces()).toEqual(places);
  });

  test("an unknown, empty or deleted item is refused and nothing is queued", async () => {
    const { app, repo, record } = await setup();
    await app.deleteRecord(record.id);
    const queued = (await repo.listOutbox()).length;

    for (const id of ["nope", "", record.id]) {
      expect(await app.moveRecord(id, "책상")).toEqual({
        ok: false,
        error: "RECORD_NOT_FOUND",
      });
    }
    expect((await repo.listOutbox()).length).toBe(queued);
    expect((await repo.listPlaces()).some((p) => p.name === "책상")).toBe(
      false,
    );
  });

  test("when the store fails, the error reaches the caller and the item is where it was", async () => {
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

    await expect(app.moveRecord(record.id, "책상")).rejects.toBeInstanceOf(
      StorageError,
    );
    expect((await repo.getRecord(record.id))?.placeId).toBe(record.placeId);
  });
});
