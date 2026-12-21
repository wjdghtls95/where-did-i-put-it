import type { Result } from "../../shared/domain/records";

export type CameraError = "NOT_ALLOWED" | "NOT_FOUND" | "UNKNOWN";
export type StreamLike = { getTracks(): { stop(): void }[] };
export type CameraDeps = {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<StreamLike>;
};

/** Rear camera, no sound (nothing is recorded but a still photo), high resolution (the default is only 640x480). */
export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: "environment",
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  },
  audio: false,
};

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
export function createCameraSession(deps: CameraDeps): {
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
        current = await deps.getUserMedia(CAMERA_CONSTRAINTS);
        return { ok: true, value: current };
      } catch (err) {
        return { ok: false, error: toCameraError(err) };
      }
    },
  };
}
