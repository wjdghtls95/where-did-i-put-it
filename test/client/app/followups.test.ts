import { describe, expect, test } from "vitest";
import { homeView, sameScreen } from "../../../src/client/app/browse";
import { createApp } from "../../../src/client/app/usecases";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { Deps } from "../../../src/shared/domain/records";

const place = (id: string, name: string, createdAt: number) => ({
  id,
  name,
  createdAt,
  updatedAt: createdAt,
});

describe("the order of places", () => {
  test("a place an old thing was just moved into comes first", () => {
    const view = homeView(
      [place("a", "서랍", 1), place("b", "선반", 2)],
      [
        { id: "new", name: "새것", placeId: "b", createdAt: 50, updatedAt: 50 },
        { id: "old", name: "옛것", placeId: "a", createdAt: 3, updatedAt: 90 },
      ],
      "",
    );

    expect(view.kind === "browse" && view.places.map((p) => p.id)).toEqual([
      "a",
      "b",
    ]);
  });
});

/** Two places with the same name, as after loading another device's backup. */
async function twins() {
  let n = 0;
  let t = 1000;
  const deps: Deps = { newId: () => `id-${++n}`, now: () => ++t };
  const repo = createMemoryRepository();
  await repo.putPlace(place("first", "서랍", 1));
  await repo.putPlace(place("second", "서랍", 2));
  await repo.putPlace(place("gone", "상자", 3));
  await repo.putPlace({ ...place("gone", "상자", 3), deletedAt: 9 });

  return { app: createApp(repo, deps), repo };
}

describe("the place that was picked from the list", () => {
  test("a thing is put into that one, not the first with the same name", async () => {
    const { app } = await twins();

    const saved = await app.addRecord({
      name: "여권",
      placeName: "서랍",
      placeId: "second",
    });

    expect(saved.ok && saved.value.placeId).toBe("second");
  });

  test("a thing is moved to that one, even from its twin", async () => {
    const { app } = await twins();
    const saved = await app.addRecord({
      name: "여권",
      placeName: "서랍",
      placeId: "first",
    });
    if (!saved.ok) throw new Error(saved.error);

    const moved = await app.moveRecord(saved.value.id, "서랍", "second");

    expect(moved.ok && moved.value.placeId).toBe("second");
  });

  test("moving to the one it is in is refused", async () => {
    const { app } = await twins();
    const saved = await app.addRecord({
      name: "여권",
      placeName: "서랍",
      placeId: "second",
    });
    if (!saved.ok) throw new Error(saved.error);

    expect(await app.moveRecord(saved.value.id, "서랍", "second")).toEqual({
      ok: false,
      error: "SAME_PLACE",
    });
  });

  test("an id that no longer exists falls back to the name", async () => {
    const { app } = await twins();

    const saved = await app.addRecord({
      name: "여권",
      placeName: "상자",
      placeId: "gone",
    });

    expect(saved.ok && saved.value.placeId).not.toBe("gone");
  });
});

describe("sameScreen", () => {
  test("is true only for the same screen of the same thing", () => {
    const item = { screen: "item", id: "a" } as const;
    expect(sameScreen(item, { screen: "item", id: "a" })).toBe(true);
    expect(sameScreen(item, { screen: "item", id: "b" })).toBe(false);
    expect(sameScreen(item, { screen: "place", id: "a" })).toBe(false);
    expect(
      sameScreen(
        { screen: "add", step: "new" },
        { screen: "add", step: "what" },
      ),
    ).toBe(false);
  });
});
