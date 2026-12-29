import { describe, expect, test } from "vitest";
import {
  homeView,
  itemView,
  placeView,
  readScreen,
} from "../../../src/client/app/browse";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

const place = (
  id: string,
  name: string,
  createdAt: number,
  more: Partial<Place> = {},
): Place => ({ id, name, createdAt, updatedAt: createdAt, ...more });

const item = (
  id: string,
  name: string,
  placeId: string,
  createdAt: number,
  more: Partial<ItemRecord> = {},
): ItemRecord => ({
  id,
  name,
  placeId,
  createdAt,
  updatedAt: createdAt,
  ...more,
});

const places = [
  place("closet", "안방 옷장", 1, { photoId: "ph-closet" }),
  place("shelf", "베란다 선반", 2),
  place("empty", "빈 서랍", 3),
  place("gone", "옛 상자", 4, { deletedAt: 9 }),
];
const items = [
  item("gloves", "아이 장갑", "closet", 10, { itemPhotoId: "ph-gloves" }),
  item("coat", "겨울 패딩", "closet", 20),
  item("chair", "캠핑 의자", "shelf", 30),
  item("old", "버린 것", "shelf", 40, { deletedAt: 41 }),
  item("lost", "여권", "gone", 50),
];

describe("homeView with nothing typed", () => {
  test("with nothing saved, says the app is empty", () => {
    expect(homeView([], [], "")).toEqual({ kind: "empty" });
  });

  test("places come with how many things are in them, the most recently used first", () => {
    const view = homeView(places, items, "");

    expect(view.kind).toBe("browse");
    if (view.kind !== "browse") return;
    expect(view.places.map((p) => [p.id, p.count])).toEqual([
      ["shelf", 1],
      ["closet", 2],
      ["empty", 0],
    ]);
  });

  test("recent things are newest first, without deleted ones", () => {
    const view = homeView(places, items, "  ");

    if (view.kind !== "browse") throw new Error(view.kind);
    expect(view.recent.map((r) => r.id)).toEqual([
      "lost",
      "chair",
      "coat",
      "gloves",
    ]);
  });

  test("a thing shows its own photo, or else the photo of its place, or none", () => {
    const view = homeView(places, items, "");

    if (view.kind !== "browse") throw new Error(view.kind);
    const cover = (id: string) =>
      view.recent.find((r) => r.id === id)?.coverPhotoId;
    expect(cover("gloves")).toBe("ph-gloves");
    expect(cover("coat")).toBe("ph-closet");
    expect(cover("chair")).toBeUndefined();
  });

  test("a thing whose place was deleted is still listed, with no place name", () => {
    const view = homeView(places, items, "");

    if (view.kind !== "browse") throw new Error(view.kind);
    expect(view.recent[0]).toEqual({
      id: "lost",
      name: "여권",
      createdAt: expect.any(Number),
    });
  });

  test("a place with no things still counts as something saved", () => {
    expect(homeView([place("p", "서랍", 1)], [], "").kind).toBe("browse");
  });
});

describe("homeView while searching", () => {
  const found = (query: string) => {
    const view = homeView(places, items, query);
    return view.kind === "results" ? view.items.map((i) => i.id) : view.kind;
  };

  test("finds by the name of the thing, ignoring spacing", () => {
    expect(found("아이장갑")).toEqual(["gloves"]);
  });

  test("finds by the name of the place too, newest first", () => {
    expect(found("옷장")).toEqual(["coat", "gloves"]);
  });

  test("a thing matching both ways is listed once", () => {
    const view = homeView(
      [place("p", "장갑 상자", 1)],
      [item("a", "장갑", "p", 2)],
      "장갑",
    );

    expect(view.kind === "results" && view.items.length).toBe(1);
  });

  test("does not find deleted things, or things by a deleted place's name", () => {
    expect(found("버린")).toBe("no-match");
    expect(found("옛 상자")).toBe("no-match");
  });

  test("says when nothing matches", () => {
    expect(found("없는것")).toBe("no-match");
  });
});

describe("itemView", () => {
  test("gives the thing, its place and the other things there, newest first", () => {
    const view = itemView(places, items, "gloves");

    expect(view).toEqual({
      id: "gloves",
      name: "아이 장갑",
      createdAt: 10,
      placeId: "closet",
      placeName: "안방 옷장",
      placePhotoId: "ph-closet",
      itemPhotoId: "ph-gloves",
      others: [
        {
          id: "coat",
          name: "겨울 패딩",
          createdAt: expect.any(Number),
          placeName: "안방 옷장",
          coverPhotoId: "ph-closet",
        },
      ],
    });
  });

  test("a thing whose place is gone has no place and no others", () => {
    expect(itemView(places, items, "lost")).toEqual({
      id: "lost",
      name: "여권",
      createdAt: 50,
      others: [],
    });
  });

  test.each(["old", "nope", ""])("gives nothing for %j", (id) => {
    expect(itemView(places, items, id)).toBeUndefined();
  });
});

describe("placeView", () => {
  test("gives the place and what is in it, newest first", () => {
    const view = placeView(places, items, "closet");

    expect(view?.name).toBe("안방 옷장");
    expect(view?.photoId).toBe("ph-closet");
    expect(view?.items.map((i) => i.id)).toEqual(["coat", "gloves"]);
  });

  test("an empty place is still a place", () => {
    expect(placeView(places, items, "empty")?.items).toEqual([]);
  });

  test.each(["gone", "nope"])("gives nothing for %j", (id) => {
    expect(placeView(places, items, id)).toBeUndefined();
  });
});

describe("readScreen", () => {
  test("reads a thing or a place from what the browser kept in its history", () => {
    expect(readScreen({ screen: "item", id: "a" })).toEqual({
      screen: "item",
      id: "a",
    });
    expect(readScreen({ screen: "place", id: "p" })).toEqual({
      screen: "place",
      id: "p",
    });
  });

  test.each(["settings"])("reads the %s screen", (screen) => {
    expect(readScreen({ screen })).toEqual({ screen });
  });

  test.each([
    undefined,
    null,
    "item",
    {},
    { screen: "item" },
    { screen: "item", id: 3 },
    { screen: "item", id: "" },
    { screen: "other", id: "a" },
  ])("anything else is the first screen: %j", (state) => {
    expect(readScreen(state)).toEqual({ screen: "home" });
  });
});
