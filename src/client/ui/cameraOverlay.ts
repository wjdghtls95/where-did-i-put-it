import type { PhotoInput } from "../../shared/domain/photos";
import type { Result } from "../../shared/domain/records";
import { type CameraError, createCameraSession } from "../app/camera";
import { photoFromVideo } from "./image";

export type CaptureResult = Result<
  PhotoInput | undefined,
  CameraError | "CAPTURE_FAILED"
>;

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`missing element #${id}`);
  }
  return found as T;
}

/** True when this page may use the camera (it needs https, or localhost). */
export function cameraAvailable(): boolean {
  return window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
}

const session = createCameraSession({
  getUserMedia: (constraints) =>
    navigator.mediaDevices.getUserMedia(constraints),
});

/**
 * Shows the camera full screen. Resolves with the photo, or with `undefined` when the user closes it.
 * The camera is always turned off again before this returns.
 */
export async function takePhoto(): Promise<CaptureResult> {
  const overlay = el<HTMLDivElement>("camera-overlay");
  const video = el<HTMLVideoElement>("camera-video");
  const shoot = el<HTMLButtonElement>("camera-shoot");
  const close = el<HTMLButtonElement>("camera-close");

  const started = await session.start();
  if (!started.ok) {
    return started;
  }
  video.srcObject = started.value as MediaStream;
  overlay.hidden = false;
  try {
    await video.play();
  } catch {
    session.stop();
    overlay.hidden = true;
    return { ok: false, error: "UNKNOWN" };
  }

  return new Promise<CaptureResult>((resolve) => {
    const finish = (result: CaptureResult) => {
      shoot.onclick = null;
      close.onclick = null;
      session.stop();
      video.srcObject = null;
      overlay.hidden = true;
      resolve(result);
    };
    close.onclick = () => finish({ ok: true, value: undefined });
    shoot.onclick = async () => {
      const photo = await photoFromVideo(video);
      finish(
        photo.ok
          ? { ok: true, value: photo.value }
          : { ok: false, error: "CAPTURE_FAILED" },
      );
    };
  });
}
