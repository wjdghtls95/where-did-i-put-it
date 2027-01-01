import { describe, expect, test } from "vitest";
import { tidyPixels } from "../../../src/client/app/tidy";
import { clientConfig } from "../../../src/client/config";

const { look } = clientConfig;

/** RGBA pixels from a list of colours. */
const pixels = (...colours: number[][]) =>
  new Uint8ClampedArray(
    colours.flatMap(([r, g, b]) => [r ?? 0, g ?? 0, b ?? 0, 255]),
  );
const brightness = (d: Uint8ClampedArray) =>
  d.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0) /
  ((d.length / 4) * 3);
const cast = (d: Uint8ClampedArray) => {
  const mean = [0, 1, 2].map((c) =>
    d.reduce((s, v, i) => (i % 4 === c ? s + v : s), 0),
  );

  return (Math.max(...mean) - Math.min(...mean)) / Math.max(...mean);
};
const dim = [
  [20, 18, 10],
  [60, 45, 25],
  [90, 70, 40],
  [40, 30, 15],
];

describe("showing a photo taken in bad light", () => {
  test("a dim photo comes out brighter", () => {
    const d = pixels(...dim);
    const before = brightness(d);
    tidyPixels(d, look);
    expect(brightness(d)).toBeGreaterThan(before * 1.5);
  });

  test("a yellow cast is reduced", () => {
    const d = pixels(...dim);
    const before = cast(d);
    tidyPixels(d, look);
    expect(cast(d)).toBeLessThan(before / 2);
  });

  test("transparency is left alone and a flat picture stays a picture", () => {
    const d = pixels([128, 128, 128], [128, 128, 128]);
    tidyPixels(d, look);
    expect(d[3]).toBe(255);
    expect(brightness(d)).toBeGreaterThan(40);
    expect(brightness(d)).toBeLessThan(220);
  });

  test("no pixels is not an error", () => {
    expect(() => tidyPixels(new Uint8ClampedArray(), look)).not.toThrow();
  });
});
