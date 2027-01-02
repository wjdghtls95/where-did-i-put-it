import { describe, expect, test } from "vitest";
import { capture } from "../../../src/client/app/camera";
import { nextLabel, saveLabel } from "../../../src/client/ui/messages";

describe("taking the picture", () => {
  // Without this the camera screen stayed up for good when taking the picture threw.
  test("an error on the way becomes a failed capture, not a screen that never closes", async () => {
    await expect(
      capture(async () => {
        throw new Error("drawImage");
      }),
    ).resolves.toEqual({ ok: false, error: "CAPTURE_FAILED" });
  });

  test("a picture that could not be read is a failed capture", async () => {
    await expect(
      capture(async () => ({ ok: false, error: "READ_FAILED" })),
    ).resolves.toEqual({ ok: false, error: "CAPTURE_FAILED" });
  });
});

describe("a button that is waiting says what it waits for", () => {
  test("next asks for the place's name, save for the thing's", () => {
    expect(nextLabel(false)).toBe("장소 이름을 골라 주세요");
    expect(nextLabel(true)).toBe("다음");
    expect(saveLabel(false)).toBe("물건 이름을 적어 주세요");
    expect(saveLabel(true)).toBe("저장");
  });
});
