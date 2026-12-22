import { describe, expect, test } from "vitest";
import { bytesToHex } from "../../src/shared/hex";

describe("bytesToHex", () => {
  test("writes every byte as two lowercase hex digits", () => {
    expect(bytesToHex(new Uint8Array([0, 1, 15, 16, 171, 255]))).toBe(
      "00010f10abff",
    );
  });

  test("nothing in gives nothing out", () => {
    expect(bytesToHex(new Uint8Array())).toBe("");
  });

  test("the length is always twice the number of bytes, and only 0-9 a-f appear", () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    const hex = bytesToHex(bytes);
    expect(hex).toHaveLength(512);
    expect(hex).toMatch(/^[0-9a-f]+$/);
  });
});
