import { describe, expect, test } from "vitest";
import { decodeBase64, encodeBase64 } from "../../../src/shared/backup/base64";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("encodeBase64", () => {
  test("matches the known encodings, with and without padding", () => {
    const text = (s: string) => new TextEncoder().encode(s);

    expect(encodeBase64(text(""))).toBe("");
    expect(encodeBase64(text("f"))).toBe("Zg==");
    expect(encodeBase64(text("fo"))).toBe("Zm8=");
    expect(encodeBase64(text("foo"))).toBe("Zm9v");
    expect(encodeBase64(text("foob"))).toBe("Zm9vYg==");
    expect(encodeBase64(text("fooba"))).toBe("Zm9vYmE=");
    expect(encodeBase64(text("foobar"))).toBe("Zm9vYmFy");
  });

  test("handles every byte value, including the ones that need the extra characters", () => {
    const all = new Uint8Array(256).map((_, i) => i);

    expect(decodeBase64(encodeBase64(all))).toEqual(all);
  });
});

describe("decodeBase64", () => {
  test("gives back exactly the bytes that were encoded, for every length", () => {
    for (let length = 0; length < 40; length += 1) {
      const original = new Uint8Array(length).map(
        (_, i) => (i * 37 + 11) % 256,
      );

      expect(decodeBase64(encodeBase64(original))).toEqual(original);
    }
  });

  test("a photo-sized input of a megabyte survives, and quickly", () => {
    const big = new Uint8Array(1024 * 1024);

    for (let i = 0; i < big.length; i += 1) {
      big[i] = i % 251;
    }

    // Only the conversion is timed; comparing a million values is not part of the work.
    const started = Date.now();
    const back = decodeBase64(encodeBase64(big));
    const took = Date.now() - started;

    expect(back?.length).toBe(big.length);
    expect(Buffer.from(back ?? []).equals(Buffer.from(big))).toBe(true);
    expect(took).toBeLessThan(1000);
  });

  test("refuses text that is not base64, instead of guessing", () => {
    for (const bad of [
      "Zg=",
      "Zg===",
      "Z",
      "Zm9v!",
      "Zm 9v",
      "Zm9v\n",
      "=Zm9",
      "Zg==Zg==",
      "한글한글",
    ]) {
      expect(decodeBase64(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });

  test("refuses padding in the middle and a last group that carries extra bits", () => {
    // "Zh==" would decode to the same byte as "Zg==" with stray bits set: there is only one right spelling.
    expect(decodeBase64("Zh==")).toBeUndefined();
    expect(decodeBase64("Zm9=")).toBeUndefined();
  });

  test("an empty text is an empty list of bytes", () => {
    expect(decodeBase64("")).toEqual(bytes());
  });
});
