import { describe, expect, test, vi } from "vitest";
import { createHaptics } from "../../../src/client/app/haptics";
import { zoomFrom } from "../../../src/client/app/motion";
import { unused } from "../../../src/client/app/suggestions";

describe("a picture growing from its card", () => {
  const card = { left: 16, top: 300, width: 100, height: 125 };
  const hero = { left: 0, top: 0, width: 400, height: 500 };

  test("starts where the card is and at its size, measured from the top left", () => {
    expect(zoomFrom(card, hero)).toEqual({
      x: 16,
      y: 300,
      scaleX: 0.25,
      scaleY: 0.25,
    });
  });

  test("is not tried when either box has no size", () => {
    expect(zoomFrom(card, { ...hero, height: 0 })).toBeUndefined();
    expect(zoomFrom({ ...card, width: 0 }, hero)).toBeUndefined();
  });
});

describe("names offered under an empty field", () => {
  test("leaves out places that are already saved, however they are spaced", () => {
    expect(unused(["옷장", "서랍장", "신발장"], ["서랍 장"])).toEqual([
      "옷장",
      "신발장",
    ]);
  });
});

describe("the small tap felt in the hand", () => {
  const engine = () => ({
    tap: vi.fn(async () => {}),
    success: vi.fn(async () => {}),
  });

  test("is given inside the app", () => {
    const e = engine();
    const haptics = createHaptics(true, e);
    haptics.tap();
    haptics.success();
    expect(e.tap).toHaveBeenCalledOnce();
    expect(e.success).toHaveBeenCalledOnce();
  });

  test("is not asked for in a browser", () => {
    const e = engine();
    createHaptics(false, e).tap();
    expect(e.tap).not.toHaveBeenCalled();
  });

  test("a phone that cannot do it changes nothing", async () => {
    const haptics = createHaptics(true, {
      tap: async () => Promise.reject(new Error("no motor")),
      success: async () => Promise.reject(new Error("no motor")),
    });
    expect(() => haptics.tap()).not.toThrow();
    await Promise.resolve();
  });
});
