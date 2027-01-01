import { describe, expect, test } from "vitest";
import {
  markOnboarded,
  savePlaces,
  shouldOnboard,
} from "../../../src/client/app/onboarding";
import { createApp } from "../../../src/client/app/usecases";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { PhotoInput } from "../../../src/shared/domain/photos";

const photo: PhotoInput = {
  data: new Uint8Array([1]).buffer,
  mime: "image/jpeg",
  width: 10,
  height: 10,
};

function setup() {
  const repo = createMemoryRepository();
  let n = 0;
  const app = createApp(repo, { newId: () => `id-${++n}`, now: () => 100 });

  return { repo, app };
}

describe("when the first-run guide is shown", () => {
  test("on a device with nothing saved", async () => {
    expect(await shouldOnboard(setup().repo)).toBe(true);
  });

  test("not again once it was finished or skipped", async () => {
    const { repo } = setup();
    await markOnboarded(repo);
    expect(await shouldOnboard(repo)).toBe(false);
  });

  test("not to someone who already uses the app", async () => {
    const { repo, app } = setup();
    await app.addRecord({ name: "여권", placeName: "서랍" });
    expect(await shouldOnboard(repo)).toBe(false);
  });

  test("not when only places are saved", async () => {
    const { repo, app } = setup();
    await app.addPlace("옷장");
    expect(await shouldOnboard(repo)).toBe(false);
  });
});

describe("adding a space before anything is in it", () => {
  test("saves the place with its photo and queues it to be sent", async () => {
    const { repo, app } = setup();
    const result = await app.addPlace(" 옷장 ", photo);
    expect(result.ok).toBe(true);
    const [place] = await repo.listPlaces();
    expect(place?.name).toBe("옷장");
    expect(place?.photoId).toBeDefined();
    expect(await repo.listPhotos()).toHaveLength(1);
    expect(await repo.listRecords()).toEqual([]);
    expect((await repo.listOutbox()).map((e) => e.kind).sort()).toEqual([
      "photo",
      "place",
    ]);
  });

  test("does not make a second place of the same name", async () => {
    const { repo, app } = setup();
    await app.addPlace("옷 장");
    await app.addPlace("옷장", photo);
    expect(await repo.listPlaces()).toHaveLength(1);
    expect((await repo.listPlaces())[0]?.photoId).toBeDefined();
  });

  test("refuses a blank name and writes nothing", async () => {
    const { repo, app } = setup();
    expect(await app.addPlace("  ")).toEqual({
      ok: false,
      error: "PLACE_REQUIRED",
    });
    expect(await repo.listPlaces()).toEqual([]);
  });

  test("the guide saves every space it was given", async () => {
    const { repo, app } = setup();
    const saved = await savePlaces(app, [
      { name: "옷장", photo },
      { name: "서랍장", photo },
    ]);
    expect(saved).toBe(2);
    expect(await repo.listPlaces()).toHaveLength(2);
  });
});
