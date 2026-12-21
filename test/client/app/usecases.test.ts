import { describe, expect, test } from "vitest";
import { createApp } from "../../../src/client/app/usecases";
import { StorageError } from "../../../src/client/storage/errors";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { Repository } from "../../../src/client/storage/repository";
import type { PhotoInput } from "../../../src/shared/domain/photos";
import type { Deps } from "../../../src/shared/domain/records";

function setup(wrap?: (repo: Repository) => Repository) {
  let n = 0;
  let t = 1000;
  const deps: Deps = { newId: () => `id-${++n}`, now: () => ++t };
  const repo = createMemoryRepository();
  return { app: createApp(wrap ? wrap(repo) : repo, deps), repo };
}

const photo = (...bytes: number[]): PhotoInput => ({
  data: new Uint8Array(bytes.length ? bytes : [1, 2, 3]).buffer,
  mime: "image/jpeg",
  width: 100,
  height: 50,
});

describe("addRecord", () => {
  test("fails and saves nothing when no place name is given", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({
      name: "볼펜",
      placeName: "  ",
      placePhoto: photo(),
    });
    expect(result).toEqual({ ok: false, error: "PLACE_REQUIRED" });
    expect(await repo.listRecords()).toEqual([]);
    expect(await repo.listPlaces()).toEqual([]);
    expect(await repo.listPhotos()).toEqual([]);
  });

  test("a new place needs a photo, and without one nothing is saved", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({ name: "볼펜", placeName: "서랍 2번" });
    expect(result).toEqual({ ok: false, error: "PLACE_PHOTO_REQUIRED" });
    expect(await repo.listRecords()).toEqual([]);
    expect(await repo.listPlaces()).toEqual([]);
    expect(await repo.listPhotos()).toEqual([]);
  });

  test("saves a new place with its photo, and the record, together", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({
      name: "볼펜",
      placeName: "서랍 2번",
      placePhoto: photo(9, 8, 7),
    });
    expect(result.ok).toBe(true);
    const places = await repo.listPlaces();
    expect(places.map((p) => p.name)).toEqual(["서랍 2번"]);
    const stored = await repo.getPhoto(places[0]?.photoId ?? "");
    expect(stored?.mime).toBe("image/jpeg");
    expect([stored?.width, stored?.height, stored?.bytes]).toEqual([
      100, 50, 3,
    ]);
    expect(new Uint8Array(stored?.data ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([9, 8, 7]),
    );
    expect((await repo.listRecords()).map((r) => r.name)).toEqual(["볼펜"]);
  });

  test("reuses an existing place with the same name, without a new photo", async () => {
    const { app, repo } = setup();
    await app.addRecord({
      name: "볼펜",
      placeName: "서랍 2번",
      placePhoto: photo(),
    });
    const before = (await repo.listPlaces())[0]?.photoId;
    const result = await app.addRecord({ name: "여권", placeName: "서랍2번" });
    expect(result.ok).toBe(true);
    const places = await repo.listPlaces();
    expect(places.length).toBe(1);
    expect(places[0]?.photoId).toBe(before);
    expect(new Set((await repo.listRecords()).map((r) => r.placeId)).size).toBe(
      1,
    );
    expect((await repo.listPhotos()).length).toBe(1);
  });

  test("a photo given for an already known place is ignored", async () => {
    const { app, repo } = setup();
    await app.addRecord({
      name: "볼펜",
      placeName: "서랍",
      placePhoto: photo(1),
    });
    await app.addRecord({
      name: "여권",
      placeName: "서랍",
      placePhoto: photo(2),
    });
    expect((await repo.listPhotos()).length).toBe(1);
  });

  test("a different place name creates a separate place with its own photo", async () => {
    const { app, repo } = setup();
    await app.addRecord({
      name: "볼펜",
      placeName: "서랍",
      placePhoto: photo(),
    });
    await app.addRecord({
      name: "여권",
      placeName: "금고",
      placePhoto: photo(),
    });
    const places = await repo.listPlaces();
    expect(places.map((p) => p.name)).toEqual(["서랍", "금고"]);
    expect(new Set(places.map((p) => p.photoId)).size).toBe(2);
  });

  test("the item photo is optional", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({
      name: "여권",
      placeName: "금고",
      placePhoto: photo(),
    });
    expect(result.ok && result.value.itemPhotoId).toBeUndefined();
    expect((await repo.listPhotos()).length).toBe(1);
  });

  test("an item photo is saved and linked to the record", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({
      name: "볼펜",
      placeName: "서랍",
      placePhoto: photo(1),
      itemPhoto: photo(4, 5),
    });
    expect(result.ok).toBe(true);
    const id = result.ok ? result.value.itemPhotoId : undefined;
    expect(id).toBeDefined();
    const stored = await repo.getPhoto(id ?? "");
    expect(new Uint8Array(stored?.data ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([4, 5]),
    );
    expect((await repo.listPhotos()).length).toBe(2);
  });

  test("an invalid item name leaves nothing behind, photos included", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({
      name: "   ",
      placeName: "새 장소",
      placePhoto: photo(),
      itemPhoto: photo(),
    });
    expect(result).toEqual({ ok: false, error: "EMPTY" });
    expect(await repo.listPlaces()).toEqual([]);
    expect(await repo.listPhotos()).toEqual([]);
  });

  test("an invalid place name is reported and nothing is saved", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({
      name: "볼펜",
      placeName: "a".repeat(101),
      placePhoto: photo(),
    });
    expect(result).toEqual({ ok: false, error: "PLACE_NAME_TOO_LONG" });
    expect(await repo.listRecords()).toEqual([]);
    expect(await repo.listPhotos()).toEqual([]);
  });

  test("a full storage is reported as a QUOTA storage error and nothing is half saved", async () => {
    const { app, repo } = setup((inner) => ({
      ...inner,
      saveBatch: async () => {
        throw new StorageError("QUOTA");
      },
    }));
    await expect(
      app.addRecord({ name: "볼펜", placeName: "서랍", placePhoto: photo() }),
    ).rejects.toMatchObject({ kind: "QUOTA" });
    expect(await repo.listRecords()).toEqual([]);
    expect(await repo.listPlaces()).toEqual([]);
    expect(await repo.listPhotos()).toEqual([]);
  });
});

describe("placeExists", () => {
  test("knows a place by name, ignoring case and spacing", async () => {
    const { app } = setup();
    expect(await app.placeExists("서랍 2번")).toBe(false);
    await app.addRecord({
      name: "볼펜",
      placeName: "서랍 2번",
      placePhoto: photo(),
    });
    expect(await app.placeExists("서랍2번")).toBe(true);
    expect(await app.placeExists("금고")).toBe(false);
  });
});

describe("searchPlaces", () => {
  test("finds a place by name and lists what was put there, with the place photo", async () => {
    const { app, repo } = setup();
    await app.addRecord({
      name: "볼펜",
      placeName: "책상 서랍",
      placePhoto: photo(5),
    });
    await app.addRecord({ name: "가위", placeName: "책상서랍" });
    await app.addRecord({
      name: "여권",
      placeName: "금고",
      placePhoto: photo(6),
    });
    const found = await app.searchPlaces("서랍");
    expect(found.length).toBe(1);
    expect(found[0]?.place.name).toBe("책상 서랍");
    expect(found[0]?.records.map((r) => r.name)).toEqual(["가위", "볼펜"]);
    const stored = await repo.getPhoto(found[0]?.place.photoId ?? "");
    expect(new Uint8Array(stored?.data ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([5]),
    );
  });

  test("an empty query lists every saved place", async () => {
    const { app } = setup();
    await app.addRecord({
      name: "볼펜",
      placeName: "서랍",
      placePhoto: photo(),
    });
    await app.addRecord({
      name: "여권",
      placeName: "금고",
      placePhoto: photo(),
    });
    expect((await app.searchPlaces("")).length).toBe(2);
    expect(await app.searchPlaces("창고")).toEqual([]);
  });
});

describe("search", () => {
  test("results include the place of each record, with the place photo id", async () => {
    const { app, repo } = setup();
    await app.addRecord({
      name: "모나미 볼펜",
      placeName: "서랍 2번",
      placePhoto: photo(),
    });
    const found = await app.search("볼펜");
    expect(found.map((f) => [f.record.name, f.place?.name])).toEqual([
      ["모나미 볼펜", "서랍 2번"],
    ]);
    const photos = await repo.listPhotos();
    expect(found[0]?.place?.photoId).toBe(photos[0]?.id);
  });
});

describe("whole flow", () => {
  test("store two items in two places, then find where the pen is, with its photo", async () => {
    const { app, repo } = setup();
    await app.addRecord({
      name: "아끼는 볼펜",
      placeName: "책상 서랍",
      placePhoto: photo(7),
    });
    await app.addRecord({
      name: "여권",
      placeName: "금고",
      placePhoto: photo(8),
    });
    const found = await app.search("볼펜");
    expect(found.length).toBe(1);
    expect(found[0]?.place?.name).toBe("책상 서랍");
    const stored = await repo.getPhoto(found[0]?.place?.photoId ?? "");
    expect(new Uint8Array(stored?.data ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([7]),
    );
    expect(await app.search("만년필")).toEqual([]);
  });
});
