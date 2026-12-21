import { describe, expect, test } from "vitest";
import { clientConfig } from "../../src/client/config";
import { sharedConfig } from "../../src/shared/config";

describe("client config", () => {
  test("the camera sizes are positive whole numbers", () => {
    for (const n of [
      clientConfig.camera.idealWidth,
      clientConfig.camera.idealHeight,
    ]) {
      expect(Number.isInteger(n) && n > 0, String(n)).toBe(true);
    }
  });

  test("the JPEG quality is above 0 and at most 1", () => {
    expect(clientConfig.image.jpegQuality).toBeGreaterThan(0);
    expect(clientConfig.image.jpegQuality).toBeLessThanOrEqual(1);
  });

  test("the camera asks for at least as many pixels as a stored photo keeps", () => {
    const longSide = Math.max(
      clientConfig.camera.idealWidth,
      clientConfig.camera.idealHeight,
    );
    expect(longSide).toBeGreaterThanOrEqual(sharedConfig.photo.maxSide);
  });

  test("the stored database has a plain, non-empty name", () => {
    expect(clientConfig.storage.dbName).toMatch(/^[a-z0-9-]+$/);
  });
});
