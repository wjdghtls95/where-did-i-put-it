import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { sha256Hex } from "../../src/server/hash";
import { createPhotoFiles, PhotoFileError } from "../../src/server/photoFiles";

const folder = () => mkdtempSync(join(tmpdir(), "wdip-photos-"));
const bytes = (...n: number[]) => new Uint8Array(n);

describe("sha256Hex", () => {
  test("matches the known value for a short text and for the same bytes", () => {
    const expected =
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    expect(sha256Hex("abc")).toBe(expected);
    expect(sha256Hex(new TextEncoder().encode("abc"))).toBe(expected);
  });
});

describe("createPhotoFiles", () => {
  test("keeps the bytes it was given and hands back the same bytes", async () => {
    const files = createPhotoFiles(folder());
    await files.write("ph-1", bytes(1, 2, 3));
    expect(await files.read("ph-1")).toEqual(bytes(1, 2, 3));
    expect(await files.has("ph-1")).toBe(true);
  });

  test("a photo that was never written is not there", async () => {
    const files = createPhotoFiles(folder());
    expect(await files.read("nope")).toBeUndefined();
    expect(await files.has("nope")).toBe(false);
  });

  test("leaves no half-written file behind after a good write", async () => {
    const dir = folder();
    await createPhotoFiles(dir).write("ph-1", bytes(1));
    expect(readdirSync(dir)).toEqual(["ph-1.jpg"]);
  });

  test("refuses ids that could leave the folder, even if an earlier check missed them", async () => {
    const dir = folder();
    const files = createPhotoFiles(dir);
    for (const bad of [
      "",
      "../x",
      "a/b",
      "a\\b",
      "..",
      ".",
      "a\0b",
      "/etc/passwd",
    ]) {
      await expect(files.write(bad, bytes(1))).rejects.toMatchObject({
        code: "PHOTO_PATH_INVALID",
      });
      await expect(files.read(bad)).rejects.toBeInstanceOf(PhotoFileError);
      await expect(files.has(bad)).rejects.toBeInstanceOf(PhotoFileError);
    }
    expect(readdirSync(dir)).toEqual([]);
  });

  test("when the last step fails, the temporary file is removed", async () => {
    const dir = folder();
    // A folder where the photo's file should go makes the final rename fail.
    mkdirSync(join(dir, "ph-1.jpg"));
    await expect(
      createPhotoFiles(dir).write("ph-1", bytes(1)),
    ).rejects.toMatchObject({ code: "PHOTO_WRITE_FAILED" });
    expect(readdirSync(dir)).toEqual(["ph-1.jpg"]);
  });

  test("reports a failed write with a code and leaves nothing half-written", async () => {
    const dir = folder();
    const notAFolder = join(dir, "file");
    writeFileSync(notAFolder, "x");
    const files = createPhotoFiles(notAFolder);
    await expect(files.write("ph-1", bytes(1))).rejects.toMatchObject({
      code: "PHOTO_WRITE_FAILED",
    });
  });

  test("writing the same photo many times at once ends with one intact file", async () => {
    const dir = folder();
    const files = createPhotoFiles(dir);
    const big = new Uint8Array(200_000).fill(7);
    await Promise.all(
      Array.from({ length: 8 }, () => files.write("ph-1", big)),
    );
    expect(await files.read("ph-1")).toEqual(big);
    expect(readdirSync(dir)).toEqual(["ph-1.jpg"]);
  });

  test("creates the folder when it does not exist yet", async () => {
    const dir = join(folder(), "deeper", "photos");
    const files = createPhotoFiles(dir);
    await files.write("ph-1", bytes(9));
    expect(await files.read("ph-1")).toEqual(bytes(9));
  });
});
