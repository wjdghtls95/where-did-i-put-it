/** What the screen shows, worked out from data. No page elements and no wording choices here. */
import type { Photo } from "../../shared/domain/photos";
import { texts } from "./messages";

/** The save button is usable when both fields have something besides spaces. Photos are never required. */
export function canSave(name: string, placeName: string): boolean {
  return name.trim() !== "" && placeName.trim() !== "";
}

export type PhotoState =
  | { kind: "none" }
  | { kind: "missing"; message: string }
  | { kind: "ready" };

/** A record can point at a photo that cannot be found; the screen then says so instead of failing. */
export function photoState(
  photoId: string | undefined,
  photo: Photo | undefined,
): PhotoState {
  if (photoId === undefined) {
    return { kind: "none" };
  }
  return photo
    ? { kind: "ready" }
    : { kind: "missing", message: texts.photoMissing };
}
