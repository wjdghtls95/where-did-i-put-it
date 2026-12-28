import { describe, expect, test } from "vitest";
import { stepToShow } from "../../../src/client/app/addFlow";
import {
  moveChoices,
  placeChoices,
  readDepth,
  readScreen,
} from "../../../src/client/app/browse";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

const place = (id: string, createdAt: number, more: Partial<Place> = {}) => ({
  id,
  name: `${id} 장`,
  createdAt,
  updatedAt: createdAt,
  ...more,
});
const item = (id: string, placeId: string, createdAt: number): ItemRecord => ({
  id,
  name: id,
  placeId,
  createdAt,
  updatedAt: createdAt,
});

const places = [
  place("old", 1, { photoId: "ph" }),
  place("used", 2),
  place("gone", 3, { deletedAt: 4 }),
];
const records = [item("a", "old", 10), item("b", "used", 20)];

describe("stepToShow", () => {
  test("asking what was put needs a chosen place; without one it asks where first", () => {
    expect(stepToShow("what", undefined)).toBe("where");
    expect(stepToShow("what", { placeName: "  " })).toBe("where");
    expect(stepToShow("what", { placeName: "서랍" })).toBe("what");
  });

  test("the other steps need nothing", () => {
    expect(stepToShow("where", undefined)).toBe("where");
    expect(stepToShow("new", undefined)).toBe("new");
  });
});

describe("placeChoices", () => {
  test("lists living places, the one used last first, with photo and count", () => {
    expect(placeChoices(places, records)).toEqual([
      { id: "used", name: "used 장", count: 1 },
      { id: "old", name: "old 장", count: 1, photoId: "ph" },
    ]);
  });
});

describe("moveChoices", () => {
  test("marks the place the thing is in now", () => {
    const choices = moveChoices(places, records, "a");

    expect(choices.map((c) => [c.id, c.current])).toEqual([
      ["used", false],
      ["old", true],
    ]);
  });

  test("marks nothing for a thing that is not there", () => {
    expect(moveChoices(places, records, "zz").some((c) => c.current)).toBe(
      false,
    );
  });
});

describe("the steps in the browser's history", () => {
  test.each(["where", "new", "what"])("reads the %s step", (step) => {
    expect(readScreen({ screen: "add", step })).toEqual({
      screen: "add",
      step,
    });
  });

  test.each([undefined, "else", 3])(
    "an odd step (%j) is the first one",
    (s) => {
      expect(readScreen({ screen: "add", step: s })).toEqual({
        screen: "add",
        step: "where",
      });
    },
  );

  test("how many screens deep we are, so saving can return to the first one", () => {
    expect(readDepth({ screen: "add", depth: 3 })).toBe(3);
  });

  test.each([
    null,
    undefined,
    {},
    { depth: -1 },
    { depth: 1.5 },
    { depth: "2" },
  ])("anything else is the first screen: %j", (state) => {
    expect(readDepth(state)).toBe(0);
  });
});
