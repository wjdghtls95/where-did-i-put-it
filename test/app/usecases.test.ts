import { describe, expect, test } from "vitest";
import { createApp } from "../../src/app/usecases";
import type { Deps } from "../../src/domain/records";
import { createMemoryRepository } from "../../src/storage/memory";

function setup() {
  let n = 0;
  let t = 1000;
  const deps: Deps = { newId: () => `id-${++n}`, now: () => ++t };
  const repo = createMemoryRepository();
  return { app: createApp(repo, deps), repo };
}

describe("addRecord", () => {
  test("fails and saves nothing when no place name is given", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({ name: "볼펜", placeName: "  " });
    expect(result).toEqual({ ok: false, error: "PLACE_REQUIRED" });
    expect(await repo.listRecords()).toEqual([]);
    expect(await repo.listPlaces()).toEqual([]);
  });

  test("saves a new place and the record together", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({ name: "볼펜", placeName: "서랍 2번" });
    expect(result.ok).toBe(true);
    expect((await repo.listPlaces()).map((p) => p.name)).toEqual(["서랍 2번"]);
    expect((await repo.listRecords()).map((r) => r.name)).toEqual(["볼펜"]);
  });

  test("reuses an existing place with the same name", async () => {
    const { app, repo } = setup();
    await app.addRecord({ name: "볼펜", placeName: "서랍 2번" });
    await app.addRecord({ name: "여권", placeName: "서랍2번" });
    expect((await repo.listPlaces()).length).toBe(1);
    const records = await repo.listRecords();
    expect(new Set(records.map((r) => r.placeId)).size).toBe(1);
  });

  test("a different place name creates a separate place", async () => {
    const { app, repo } = setup();
    await app.addRecord({ name: "볼펜", placeName: "서랍" });
    await app.addRecord({ name: "여권", placeName: "금고" });
    expect((await repo.listPlaces()).map((p) => p.name)).toEqual([
      "서랍",
      "금고",
    ]);
    const records = await repo.listRecords();
    expect(new Set(records.map((r) => r.placeId)).size).toBe(2);
  });

  test("an invalid item name leaves no new place behind", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({ name: "   ", placeName: "새 장소" });
    expect(result).toEqual({ ok: false, error: "EMPTY" });
    expect(await repo.listPlaces()).toEqual([]);
  });

  test("an invalid place name is reported and nothing is saved", async () => {
    const { app, repo } = setup();
    const result = await app.addRecord({
      name: "볼펜",
      placeName: "a".repeat(101),
    });
    expect(result).toEqual({ ok: false, error: "PLACE_NAME_TOO_LONG" });
    expect(await repo.listRecords()).toEqual([]);
  });
});

describe("search", () => {
  test("results include the place name of each record", async () => {
    const { app } = setup();
    await app.addRecord({ name: "모나미 볼펜", placeName: "서랍 2번" });
    const found = await app.search("볼펜");
    expect(found.map((f) => [f.record.name, f.place?.name])).toEqual([
      ["모나미 볼펜", "서랍 2번"],
    ]);
  });
});

describe("whole flow", () => {
  test("store two items in two places, then find where the pen is", async () => {
    const { app } = setup();
    await app.addRecord({ name: "아끼는 볼펜", placeName: "책상 서랍" });
    await app.addRecord({ name: "여권", placeName: "금고" });
    const found = await app.search("볼펜");
    expect(found.length).toBe(1);
    expect(found[0]?.place?.name).toBe("책상 서랍");
    expect(await app.search("만년필")).toEqual([]);
  });
});
