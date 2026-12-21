import { describe, expect, test } from "vitest";
import {
  type CameraDeps,
  cameraConstraints,
  createCameraSession,
  type StreamLike,
} from "../../../src/client/app/camera";
import { clientConfig } from "../../../src/client/config";

function fakeStream() {
  const state = { stopped: 0 };
  const stream: StreamLike = {
    getTracks: () => [{ stop: () => void state.stopped++ }],
  };
  return { stream, state };
}

function depsReturning(
  ...streams: StreamLike[]
): CameraDeps & { calls: unknown[] } {
  const calls: unknown[] = [];
  let i = 0;
  return {
    calls,
    getUserMedia: async (constraints) => {
      calls.push(constraints);
      const next = streams[i++];
      if (!next) {
        throw new Error("no more streams");
      }
      return next;
    },
  };
}

function depsRejecting(name: string): CameraDeps {
  return {
    getUserMedia: async () => {
      throw new DOMException("x", name);
    },
  };
}

describe("camera session", () => {
  test("asks for the camera and size in the client config, and never for sound", async () => {
    const a = fakeStream();
    const deps = depsReturning(a.stream);
    await createCameraSession(deps).start();
    const { camera } = clientConfig;
    expect(deps.calls).toEqual([cameraConstraints(camera)]);
    expect(cameraConstraints(camera).audio).toBe(false);
    expect(cameraConstraints(camera).video).toMatchObject({
      facingMode: camera.facingMode,
      width: { ideal: camera.idealWidth },
      height: { ideal: camera.idealHeight },
    });
  });

  test("starting a second time stops the first camera", async () => {
    const a = fakeStream();
    const b = fakeStream();
    const session = createCameraSession(depsReturning(a.stream, b.stream));
    await session.start();
    await session.start();
    expect(a.state.stopped).toBe(1);
    expect(b.state.stopped).toBe(0);
  });

  test("stop turns the camera off, and stopping twice is harmless", async () => {
    const a = fakeStream();
    const session = createCameraSession(depsReturning(a.stream));
    await session.start();
    session.stop();
    session.stop();
    expect(a.state.stopped).toBe(1);
  });

  test("the camera can be started again after it was stopped", async () => {
    const a = fakeStream();
    const b = fakeStream();
    const session = createCameraSession(depsReturning(a.stream, b.stream));
    await session.start();
    session.stop();
    const again = await session.start();
    expect(again.ok).toBe(true);
    expect(a.state.stopped).toBe(1);
  });

  test("a refused permission is reported as NOT_ALLOWED", async () => {
    const session = createCameraSession(depsRejecting("NotAllowedError"));
    expect(await session.start()).toEqual({ ok: false, error: "NOT_ALLOWED" });
  });

  test("a missing camera is reported as NOT_FOUND", async () => {
    const session = createCameraSession(depsRejecting("NotFoundError"));
    expect(await session.start()).toEqual({ ok: false, error: "NOT_FOUND" });
  });

  test("any other failure is reported as UNKNOWN", async () => {
    const session = createCameraSession({
      getUserMedia: async () => {
        throw new Error("boom");
      },
    });
    expect(await session.start()).toEqual({ ok: false, error: "UNKNOWN" });
  });
});
