import { type PhotoRules, sharedConfig } from "../config";
import type { Result } from "./records";

export const BYTES_PER_MEGABYTE = 1024 * 1024;

/** A size in whole megabytes, rounded down. */
export function megabytes(bytes: number): number {
  return Math.floor(bytes / BYTES_PER_MEGABYTE);
}

/** A stored photo. The pixels are kept as plain bytes so every browser can store them the same way. */
export type Photo = {
  id: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  data: ArrayBuffer;
  createdAt: number;
};

/** A photo before it gets an id and a time. */
export type PhotoInput = {
  data: ArrayBuffer;
  mime: string;
  width: number;
  height: number;
};

export type SizeError = "INVALID_SIZE";
export type FileError = "NOT_IMAGE" | "EMPTY" | "TOO_BIG";
/** A file problem, or a file that looked fine but could not be decoded as a picture. */
export type ImageError = FileError | "READ_FAILED";

const isPositive = (n: number) => Number.isFinite(n) && n > 0;

/** The size to draw a photo at so its longer side is at most `rules.maxSide`. Never enlarges. */
export function fitWithin(
  width: number,
  height: number,
  rules: Pick<PhotoRules, "maxSide"> = sharedConfig.photo,
): Result<{ width: number; height: number }, SizeError> {
  if (!isPositive(width) || !isPositive(height)) {
    return { ok: false, error: "INVALID_SIZE" };
  }
  const scale = Math.min(1, rules.maxSide / Math.max(width, height));
  return {
    ok: true,
    value: {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    },
  };
}

/** A quick check of a chosen file, before spending time on decoding it. */
export function checkImageFile(
  file: { type: string; size: number },
  rules: Pick<PhotoRules, "maxFileBytes"> = sharedConfig.photo,
): Result<true, FileError> {
  if (!file.type.startsWith("image/")) {
    return { ok: false, error: "NOT_IMAGE" };
  }
  if (!isPositive(file.size)) {
    return { ok: false, error: "EMPTY" };
  }
  if (file.size > rules.maxFileBytes) {
    return { ok: false, error: "TOO_BIG" };
  }
  return { ok: true, value: true };
}
