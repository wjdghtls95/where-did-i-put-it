import { sharedConfig } from "../config";
import type { Photo } from "../domain/photos";
import type { Place } from "../domain/places";
import type { ItemRecord } from "../domain/records";
import { encodeBase64 } from "./base64";
import type { BackupFile, BackupPhoto } from "./format";

export type BuildInput = {
  places: readonly Place[];
  records: readonly ItemRecord[];
  photos: readonly Photo[];
  /** False leaves the photos out, which makes a small file that fits in an email. */
  includePhotos: boolean;
  now: number;
};

/** Orders by id, so the same data always gives the same file. */
const byId = <T extends { id: string }>(a: T, b: T) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** A place or record without its photo link. */
export function withoutPhotoLink<T extends object>(item: T, key: string): T {
  const { [key]: _removed, ...rest } = item as Record<string, unknown>;

  return rest as T;
}

function toBackupPhoto(photo: Photo): BackupPhoto {
  return {
    id: photo.id,
    mime: photo.mime,
    width: photo.width,
    height: photo.height,
    createdAt: photo.createdAt,
    data: encodeBase64(new Uint8Array(photo.data)),
  };
}

/**
 * Makes the contents of a backup file from what is stored.
 *
 * Without photos, the links to photos are removed too, so a place restored from this file shows
 * "add a photo" instead of pointing at a photo that is not there.
 */
export function buildBackup(input: BuildInput): BackupFile {
  const places = [...input.places].sort(byId);
  const records = [...input.records].sort(byId);

  if (!input.includePhotos) {
    return {
      format: sharedConfig.backup.format,
      version: sharedConfig.backup.version,
      createdAt: input.now,
      includesPhotos: false,
      places: places.map((p) => withoutPhotoLink(p, "photoId")),
      records: records.map((r) => withoutPhotoLink(r, "itemPhotoId")),
      photos: [],
    };
  }

  // Only photos that something still points at: photos that were replaced are not worth carrying.
  const wanted = new Set<string>();

  for (const place of places) {
    if (place.photoId !== undefined) {
      wanted.add(place.photoId);
    }
  }

  for (const record of records) {
    if (record.itemPhotoId !== undefined) {
      wanted.add(record.itemPhotoId);
    }
  }

  const photos = input.photos
    .filter((photo) => wanted.has(photo.id))
    .sort(byId)
    .map(toBackupPhoto);

  return {
    format: sharedConfig.backup.format,
    version: sharedConfig.backup.version,
    createdAt: input.now,
    includesPhotos: true,
    places,
    records,
    photos,
  };
}
