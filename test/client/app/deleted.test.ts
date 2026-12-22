import { describe, expect, test } from "vitest";
import { createApp } from "../../../src/client/app/usecases";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { PhotoInput } from "../../../src/shared/domain/photos";
import type { Deps } from "../../../src/shared/domain/records";

const photo = (): PhotoInput => ({
  data: new Uint8Array([1]).buffer,
  mime: "image/jpeg",
  width: 10,
  height: 10,
});

async function setup() {
  let n = 0;
  const deps: Deps = { newId: () => `id-${++n}`, now: () => 1000 + n };
  const repo = createMemoryRepository();
  const app = createApp(repo, deps);
  await app.addRecord({ name: "볼펜", placeName: "서랍", placePhoto: photo() });
  return { app, repo };
}

/** Marks everything saved so far as deleted, the way a later "delete" feature will. */
async function deleteAll(repo: Awaited<ReturnType<typeof setup>>["repo"]) {
  for (const record of await repo.listRecords()) {
    await repo.putRecord({ ...record, deletedAt: 99 });
  }
  for (const place of await repo.listPlaces()) {
    await repo.putPlace({ ...place, deletedAt: 99 });
  }
}

describe("deleted items in the app", () => {
  test("a deleted record is not found by the item search", async () => {
    const { app, repo } = await setup();
    expect((await app.search("볼펜")).length).toBe(1);
    await deleteAll(repo);
    expect(await app.search("볼펜")).toEqual([]);
    expect(await app.search("")).toEqual([]);
  });

  test("a record whose place was deleted is still found, shown without a place", async () => {
    const { app, repo } = await setup();
    for (const place of await repo.listPlaces()) {
      await repo.putPlace({ ...place, deletedAt: 99 });
    }
    const found = await app.search("볼펜");
    expect(found.length).toBe(1);
    expect(found[0]?.place).toBeUndefined();
  });

  test("a deleted place is not found by the place search", async () => {
    const { app, repo } = await setup();
    await deleteAll(repo);
    expect(await app.searchPlaces("")).toEqual([]);
  });

  test("a deleted place no longer counts as an existing place", async () => {
    const { app, repo } = await setup();
    expect(await app.placeExists("서랍")).toBe(true);
    await deleteAll(repo);
    expect(await app.placeExists("서랍")).toBe(false);
  });

  test("a new record with the name of a deleted place needs a new place photo, and makes a new place", async () => {
    const { app, repo } = await setup();
    await deleteAll(repo);
    expect(await app.addRecord({ name: "여권", placeName: "서랍" })).toEqual({
      ok: false,
      error: "PLACE_PHOTO_REQUIRED",
    });
    const saved = await app.addRecord({
      name: "여권",
      placeName: "서랍",
      placePhoto: photo(),
    });
    expect(saved.ok).toBe(true);
    const places = await repo.listPlaces();
    expect(places.length).toBe(2);
    expect(places.filter((p) => p.deletedAt === undefined).length).toBe(1);
  });
});
