import { describe, expect, test } from "vitest";
import {
  cameraConstraints,
  createCameraSession,
  type StreamLike,
} from "../../../src/client/app/camera";
import { createApp } from "../../../src/client/app/usecases";
import { clientConfig } from "../../../src/client/config";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import { sharedConfig } from "../../../src/shared/config";
import type { PhotoInput } from "../../../src/shared/domain/photos";
import type { Deps } from "../../../src/shared/domain/records";

const photo = (): PhotoInput => ({
  data: new Uint8Array([1]).buffer,
  mime: "image/jpeg",
  width: 10,
  height: 10,
});

describe("the app follows the name limit it is given", () => {
  function setup(nameMaxLength: number) {
    let n = 0;
    const deps: Deps = { newId: () => `id-${++n}`, now: () => n };
    return createApp(createMemoryRepository(), deps, { nameMaxLength });
  }

  test("an item name over the limit is rejected, one at the limit is saved", async () => {
    const app = setup(3);
    expect(
      await app.addRecord({
        name: "abcd",
        placeName: "x",
        placePhoto: photo(),
      }),
    ).toEqual({ ok: false, error: "TOO_LONG" });
    expect(
      (
        await app.addRecord({
          name: "abc",
          placeName: "x",
          placePhoto: photo(),
        })
      ).ok,
    ).toBe(true);
  });

  test("a limit above the default lets a longer name through every step", async () => {
    // Longer than the default limit, so a step that ignored the given limit would refuse it.
    const longName = "a".repeat(sharedConfig.limits.nameMaxLength + 50);
    const app = setup(sharedConfig.limits.nameMaxLength + 100);
    const saved = await app.addRecord({
      name: longName,
      placeName: longName,
      placePhoto: photo(),
    });
    expect(saved.ok).toBe(true);
  });

  test("a place name over the limit is rejected", async () => {
    const app = setup(3);
    expect(
      await app.addRecord({
        name: "ok",
        placeName: "abcd",
        placePhoto: photo(),
      }),
    ).toEqual({ ok: false, error: "PLACE_NAME_TOO_LONG" });
  });
});

describe("the camera follows the settings it is given", () => {
  const stream: StreamLike = { getTracks: () => [] };

  test("the request is built from the settings", () => {
    const constraints = cameraConstraints({
      facingMode: "user",
      idealWidth: 640,
      idealHeight: 480,
    });
    expect(constraints.audio).toBe(false);
    expect(constraints.video).toEqual({
      facingMode: "user",
      width: { ideal: 640 },
      height: { ideal: 480 },
    });
  });

  test("a session asks the camera for what its settings say", async () => {
    const asked: unknown[] = [];
    const session = createCameraSession(
      {
        getUserMedia: async (constraints) => {
          asked.push(constraints);
          return stream;
        },
      },
      { facingMode: "user", idealWidth: 320, idealHeight: 240 },
    );
    await session.start();
    expect(asked).toEqual([
      cameraConstraints({
        facingMode: "user",
        idealWidth: 320,
        idealHeight: 240,
      }),
    ]);
  });

  test("without settings it uses the ones in the client config", async () => {
    const asked: unknown[] = [];
    await createCameraSession({
      getUserMedia: async (constraints) => {
        asked.push(constraints);
        return stream;
      },
    }).start();
    expect(asked).toEqual([cameraConstraints(clientConfig.camera)]);
  });
});
