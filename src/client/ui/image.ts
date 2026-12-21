import {
  checkImageFile,
  fitWithin,
  type ImageError,
  type PhotoInput,
} from "../../shared/domain/photos";
import type { Result } from "../../shared/domain/records";
import { clientConfig } from "../config";

const FAILED: Result<PhotoInput, "READ_FAILED"> = {
  ok: false,
  error: "READ_FAILED",
};

/**
 * Draws a picture smaller and saves it as JPEG.
 * Saving it again like this also drops the location and other details stored inside a photo file.
 */
async function toJpeg(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<Result<PhotoInput, "READ_FAILED">> {
  const size = fitWithin(width, height);
  if (!size.ok) {
    return FAILED;
  }
  const canvas = document.createElement("canvas");
  canvas.width = size.value.width;
  canvas.height = size.value.height;
  const context = canvas.getContext("2d");
  if (!context) {
    return FAILED;
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", clientConfig.image.jpegQuality),
  );
  if (!blob) {
    return FAILED;
  }
  return {
    ok: true,
    value: {
      data: await blob.arrayBuffer(),
      mime: "image/jpeg",
      width: canvas.width,
      height: canvas.height,
    },
  };
}

export function photoFromVideo(
  video: HTMLVideoElement,
): Promise<Result<PhotoInput, "READ_FAILED">> {
  return toJpeg(video, video.videoWidth, video.videoHeight);
}

/** Reads the picture with its rotation applied, using an <img> when the bitmap way is not available. */
async function decode(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}> {
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        release: () => URL.revokeObjectURL(url),
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }
}

export async function photoFromFile(
  file: File,
): Promise<Result<PhotoInput, ImageError>> {
  const check = checkImageFile(file);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  try {
    const decoded = await decode(file);
    try {
      return await toJpeg(decoded.source, decoded.width, decoded.height);
    } finally {
      decoded.release();
    }
  } catch {
    return FAILED;
  }
}
