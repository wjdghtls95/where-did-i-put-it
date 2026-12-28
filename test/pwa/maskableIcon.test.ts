import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const manifest = JSON.parse(
  readFileSync(root("public/manifest.webmanifest"), "utf8"),
) as { icons: { src: string; purpose?: string }[] };

/** Android keeps only the middle circle of a maskable icon, this share of the side from the centre. */
const SAFE_RADIUS_SHARE = 0.4;

/** A pixel this far from the background color counts as drawn. */
const MIN_CONTRAST = 60;

type Picture = { size: number; pixel: (x: number, y: number) => number[] };

/** Four bytes of a PNG as a big-endian number, with no help from Node's Buffer. */
const word = (bytes: Uint8Array, at: number) =>
  (bytes[at] ?? 0) * 2 ** 24 +
  (bytes[at + 1] ?? 0) * 2 ** 16 +
  (bytes[at + 2] ?? 0) * 2 ** 8 +
  (bytes[at + 3] ?? 0);

/** Opens the zlib wrapping of a PNG's image data, with the browser-standard decompressor. */
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));

  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Reads an 8-bit, not-interlaced PNG of colour type 2 (RGB) or 6 (RGBA) into pixels. Only what the
 * icon files need: a test helper, not a general decoder.
 */
async function readPng(path: string): Promise<Picture> {
  const bytes = readFileSync(root(path));
  const width = word(bytes, 16);
  const height = word(bytes, 20);
  const colorType = bytes[25];
  const channels = colorType === 6 ? 4 : 3;
  expect([bytes[24], bytes[28]]).toEqual([8, 0]);
  expect([2, 6]).toContain(colorType);

  const parts: Uint8Array[] = [];
  for (let at = 8; at < bytes.length; ) {
    const length = word(bytes, at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (name === "IDAT") {
      parts.push(bytes.subarray(at + 8, at + 8 + length));
    }
    at += 12 + length;
  }
  const joined = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  const raw = await inflate(joined);

  const stride = width * channels;
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    for (let i = 0; i < stride; i++) {
      const value = raw[y * (stride + 1) + 1 + i] ?? 0;
      const left = i >= channels ? (out[y * stride + i - channels] ?? 0) : 0;
      const up = y > 0 ? (out[(y - 1) * stride + i] ?? 0) : 0;
      const upLeft =
        y > 0 && i >= channels
          ? (out[(y - 1) * stride + i - channels] ?? 0)
          : 0;
      const guess = left + up - upLeft;
      const paeth = [left, up, upLeft].reduce((best, c) =>
        Math.abs(guess - c) < Math.abs(guess - best) ? c : best,
      );
      const predictor = [0, left, up, (left + up) >> 1, paeth][filter] ?? 0;
      out[y * stride + i] = (value + predictor) & 0xff;
    }
  }

  return {
    size: width,
    pixel: (x, y) => [
      ...out.subarray(
        y * stride + x * channels,
        y * stride + (x + 1) * channels,
      ),
    ],
  };
}

/** How far apart two colors are (the largest difference in one channel). */
const apart = (a: number[], b: number[]) =>
  Math.max(...[0, 1, 2].map((i) => Math.abs((a[i] ?? 0) - (b[i] ?? 0))));

/** A pixel is part of the picture when it clearly differs from the background in the corner. */
const drawn = (picture: Picture, x: number, y: number) =>
  apart(picture.pixel(x, y), picture.pixel(0, 0)) > MIN_CONTRAST;

describe("the icon declared as maskable", () => {
  let picture: Picture;

  beforeAll(async () => {
    const entry = manifest.icons.find((i) => i.purpose === "maskable");
    picture = await readPng(`public/${entry?.src}`);
  });

  test("is read correctly: a plain background with a frame and a dot drawn on it", () => {
    // This guards the reader itself, so the measurements below mean something.
    expect(picture.pixel(0, 0).slice(0, 3)).toEqual(
      picture.pixel(picture.size - 1, picture.size - 1).slice(0, 3),
    );
    // Whole numbers only: a pixel has no fractional position. The dot sits lower right of the
    // middle, and the top edge of the frame is a little under a quarter of the way down.
    const dot = Math.floor(picture.size * 0.566);
    const middle = Math.floor(picture.size / 2);
    const frameTop = Math.floor(picture.size * 0.235);
    expect(drawn(picture, dot, dot)).toBe(true);
    expect(drawn(picture, middle, frameTop)).toBe(true);
    // The empty inside of the frame is the background again.
    expect(drawn(picture, middle - 40, middle - 40)).toBe(false);
  });

  test("fills the whole square, so the shape Android cuts out of it has no empty edge", () => {
    for (const [x, y] of [
      [0, 0],
      [picture.size - 1, 0],
      [0, picture.size - 1],
      [picture.size - 1, picture.size - 1],
    ] as const) {
      const [, , , alpha = 255] = picture.pixel(x, y);
      expect(alpha, `corner ${x},${y}`).toBe(255);
    }
  });

  test("keeps the whole picture inside the middle circle that Android never cuts", () => {
    const centre = picture.size / 2;
    let farthest = 0;

    for (let y = 0; y < picture.size; y++) {
      for (let x = 0; x < picture.size; x++) {
        if (drawn(picture, x, y)) {
          farthest = Math.max(
            farthest,
            Math.hypot(x + 0.5 - centre, y + 0.5 - centre),
          );
        }
      }
    }

    expect(farthest).toBeGreaterThan(0);
    expect(farthest).toBeLessThanOrEqual(picture.size * SAFE_RADIUS_SHARE);
  });
});
