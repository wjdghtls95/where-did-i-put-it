import type { Result } from "../../shared/domain/records";
import { type CameraConfig, clientConfig } from "../config";

export type CameraError = "NOT_ALLOWED" | "NOT_FOUND" | "UNKNOWN";
export type StreamLike = { getTracks(): { stop(): void }[] };
export type CameraDeps = {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<StreamLike>;
};

/** What to ask the camera for: the chosen camera and size, and never sound (only a still photo is taken). */
export function cameraConstraints(
  camera: CameraConfig,
): MediaStreamConstraints {
  return {
    video: {
      facingMode: camera.facingMode,
      width: { ideal: camera.idealWidth },
      height: { ideal: camera.idealHeight },
    },
    audio: false,
  };
}

function toCameraError(err: unknown): CameraError {
  const name =
    typeof err === "object" && err !== null && "name" in err
      ? String((err as { name: unknown }).name)
      : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "NOT_ALLOWED";
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return "NOT_FOUND";
  }
  return "UNKNOWN";
}

/** Holds at most one running camera. Starting again turns the previous one off first (issue 011). */
export function createCameraSession(
  deps: CameraDeps,
  camera: CameraConfig = clientConfig.camera,
): {
  start(): Promise<Result<StreamLike, CameraError>>;
  stop(): void;
} {
  let current: StreamLike | undefined;

  function stop(): void {
    if (!current) {
      return;
    }
    for (const track of current.getTracks()) {
      track.stop();
    }
    current = undefined;
  }

  return {
    stop,
    async start() {
      stop();
      try {
        current = await deps.getUserMedia(cameraConstraints(camera));
        return { ok: true, value: current };
      } catch (err) {
        return { ok: false, error: toCameraError(err) };
      }
    },
  };
}

/** Runs the taking of a picture; whatever goes wrong, there is an answer and the camera can close. */
export async function capture<T>(
  take: () => Promise<Result<T, unknown>>,
): Promise<Result<T, "CAPTURE_FAILED">> {
  try {
    const taken = await take();
    if (taken.ok) {
      return taken;
    }
  } catch {
    // Answered below, like a picture that could not be read.
  }

  return { ok: false, error: "CAPTURE_FAILED" };
}
