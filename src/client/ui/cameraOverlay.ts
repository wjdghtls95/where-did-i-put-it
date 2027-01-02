import type { PhotoInput } from "../../shared/domain/photos";
import type { Result } from "../../shared/domain/records";
import { type CameraError, capture, createCameraSession } from "../app/camera";
import { el } from "./dom";
import { photoFromVideo } from "./image";
import { sinkAway } from "./motion";

export type CaptureResult = Result<
  PhotoInput | undefined,
  CameraError | "CAPTURE_FAILED"
>;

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
    const finish = async (result: CaptureResult) => {
      shoot.onclick = null;
      close.onclick = null;
      // The picture holds still while the screen goes away.
      video.pause();
      await sinkAway(overlay);
      session.stop();
      video.srcObject = null;
      overlay.hidden = true;
      resolve(result);
    };
    close.onclick = () => finish({ ok: true, value: undefined });
    shoot.onclick = async () => {
      // A blink, so the press is seen at once.
      overlay.classList.add("blink");
      const photo = await capture(() => photoFromVideo(video));
      await finish(photo);
      overlay.classList.remove("blink");
    };
  });
}
