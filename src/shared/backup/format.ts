import type { Photo } from "../domain/photos";
import type { Place } from "../domain/places";
import type { ItemRecord } from "../domain/records";

/** A photo as it is written in a backup file: its details, and its bytes as base64 text. */
export type BackupPhoto = {
  id: string;
  mime: string;
  width: number;
  height: number;
  createdAt: number;
  data: string;
};

/**
 * What a backup file holds, as written.
 *
 * Deleted places and records are kept (with their deletion mark), so restoring a backup on a
 * device that still has them marks them deleted there too instead of bringing them back.
 */
export type BackupFile = {
  /** Names the kind of file, so a different JSON file is not mistaken for a backup. */
  format: string;
  /** Raised when the layout changes in a way an older app could not read. */
  version: number;
  createdAt: number;
  /** False when the photos were left out to make the file small. */
  includesPhotos: boolean;
  places: Place[];
  records: ItemRecord[];
  photos: BackupPhoto[];
};

/** A backup that has been read and checked: photos are real bytes again. */
export type Backup = {
  createdAt: number;
  includesPhotos: boolean;
  places: Place[];
  records: ItemRecord[];
  photos: Photo[];
};

export type BackupErrorCode =
  | "BACKUP_NOT_JSON"
  | "BACKUP_NOT_OURS"
  | "BACKUP_TOO_NEW"
  | "BACKUP_INVALID";

/** Why a file could not be read. `where` names the part that is wrong, such as `records[3]`. */
export type BackupError = { code: BackupErrorCode; where?: string };
