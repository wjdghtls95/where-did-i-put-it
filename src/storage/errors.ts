export type StorageErrorKind = "QUOTA" | "UNAVAILABLE" | "UNKNOWN";

export class StorageError extends Error {
  constructor(
    readonly kind: StorageErrorKind,
    readonly cause?: unknown,
  ) {
    super(`storage error: ${kind}`);
  }
}

const UNAVAILABLE_NAMES = new Set([
  "SecurityError",
  "InvalidStateError",
  "NotAllowedError",
  "UnknownError",
]);

/** Tells "storage is full" apart from "storage is blocked", so the screen can say what to do. */
export function toStorageError(err: unknown): StorageError {
  if (err instanceof StorageError) {
    return err;
  }
  const name = err instanceof DOMException ? err.name : "";
  if (name === "QuotaExceededError") {
    return new StorageError("QUOTA", err);
  }
  if (UNAVAILABLE_NAMES.has(name)) {
    return new StorageError("UNAVAILABLE", err);
  }
  return new StorageError("UNKNOWN", err);
}
