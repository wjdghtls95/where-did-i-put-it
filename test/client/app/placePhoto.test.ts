import { describe, expect, test } from "vitest";
import { createApp } from "../../../src/client/app/usecases";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { PhotoInput } from "../../../src/shared/domain/photos";

const photo = (byte = 1): PhotoInput => ({
  data: new Uint8Array([byte]).buffer,
  mime: "image/jpeg",
  width: 10,
  height: 10,
});

function setup(startAt = 100) {
  const repo = createMemoryRepository();
  let n = 0;
  let clock = startAt;
  const app = createApp(repo, {
    newId: () => `id-${++n}`,
    now: () => clock,
  });
  return { repo, app, setClock: (t: number) => (clock = t) };
}

describe("a new place without a photo", () => {
  test("is saved, with its record, and has no photo", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({ name: "볼펜", placeName: "서랍 2번" });
    expect(result.ok).toBe(true);
    const [place] = await repo.listPlaces();
    expect(place?.name).toBe("서랍 2번");
    expect(place?.photoId).toBeUndefined();
    expect(await repo.listPhotos()).toEqual([]);
    expect((await repo.listOutbox()).map((e) => e.kind).sort()).toEqual([
      "place",
      "record",
    ]);
  });

  test("is reused by the next record with the same name, still without a photo", async () => {
    const { app, repo } = setup();
    await app.addRecord({ name: "볼펜", placeName: "서랍" });
    await app.addRecord({ name: "가위", placeName: " 서랍 " });
    expect((await repo.listPlaces()).length).toBe(1);
  });
});

describe("setPlacePhoto", () => {
  test("gives a place a photo, and the place and the photo are queued to be sent", async () => {
    const { app, repo, setClock } = setup(100);
    await app.addRecord({ name: "볼펜", placeName: "서랍" });
    const [place] = await repo.listPlaces();
    setClock(500);
    const result = await app.setPlacePhoto(place?.id ?? "", photo(7));
    expect(result.ok).toBe(true);
    const after = await repo.getPlace(place?.id ?? "");
    expect(after?.photoId).toBeDefined();
    expect(after?.updatedAt).toBe(500);
    expect((await repo.getPhoto(after?.photoId ?? ""))?.bytes).toBe(1);
    const queued = await repo.listOutbox();
    expect(queued.find((e) => e.key === `place:${place?.id}`)?.version).toBe(
      500,
    );
    expect(queued.some((e) => e.kind === "photo")).toBe(true);
  });

  test("the update time always goes up, even if the clock has not moved, so a server takes it as newer", async () => {
    const { app, repo } = setup(100);
    await app.addRecord({ name: "볼펜", placeName: "서랍" });
    const [place] = await repo.listPlaces();
    await app.setPlacePhoto(place?.id ?? "", photo());
    const after = await repo.getPlace(place?.id ?? "");
    expect(after?.updatedAt).toBeGreaterThan(place?.updatedAt ?? 0);
  });

  test("a place that does not exist, or was deleted, is refused and nothing is saved", async () => {
    const { app, repo } = setup();
    expect(await app.setPlacePhoto("nope", photo())).toEqual({
      ok: false,
      error: "PLACE_NOT_FOUND",
    });
    await app.addRecord({ name: "볼펜", placeName: "서랍" });
    const [place] = await repo.listPlaces();
    await repo.putPlace({
      ...(place as NonNullable<typeof place>),
      updatedAt: 999,
      deletedAt: 999,
    });
    expect(await app.setPlacePhoto(place?.id ?? "", photo())).toEqual({
      ok: false,
      error: "PLACE_NOT_FOUND",
    });
    expect(await repo.listPhotos()).toEqual([]);
  });

  test("a second photo replaces the first one on the place", async () => {
    const { app, repo, setClock } = setup(100);
    await app.addRecord({
      name: "볼펜",
      placeName: "서랍",
      placePhoto: photo(1),
    });
    const [place] = await repo.listPlaces();
    const first = place?.photoId;
    setClock(900);
    await app.setPlacePhoto(place?.id ?? "", photo(2));
    const after = await repo.getPlace(place?.id ?? "");
    expect(after?.photoId).toBeDefined();
    expect(after?.photoId).not.toBe(first);
  });

  test("the records that point at the place are not touched", async () => {
    const { app, repo } = setup();
    await app.addRecord({ name: "볼펜", placeName: "서랍" });
    const [place] = await repo.listPlaces();
    const [before] = await repo.listRecords();
    await app.setPlacePhoto(place?.id ?? "", photo());
    expect(await repo.listRecords()).toEqual([before]);
  });
});
