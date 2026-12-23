import { sharedConfig } from "../config";
import {
  looksLikeJpeg,
  validateId,
  validatePlacePayload,
  validateRecordPayload,
} from "../contract/validate";
import type { Photo } from "../domain/photos";
import type { Result } from "../domain/records";
import { decodeBase64 } from "./base64";
import type { Backup, BackupError } from "./format";

type Body = Record<string, unknown>;

const isBody = (input: unknown): input is Body =>
  typeof input === "object" && input !== null && !Array.isArray(input);

const isWholeNumber = (n: unknown, least: number): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= least;

const fail = (
  code: BackupError["code"],
  where?: string,
): { ok: false; error: BackupError } => ({
  ok: false,
  error: where === undefined ? { code } : { code, where },
});

/** How many text characters the largest allowed photo takes up as base64, with room for padding. */
const BASE64_GROWTH_NUMERATOR = 4;
const BASE64_GROWTH_DENOMINATOR = 3;
const BASE64_SLACK = 4;
const longestPhotoText =
  Math.ceil(
    (sharedConfig.sync.maxPhotoBytes * BASE64_GROWTH_NUMERATOR) /
      BASE64_GROWTH_DENOMINATOR,
  ) + BASE64_SLACK;

/** Reads one photo of the file, or nothing if it cannot be trusted. */
function readPhoto(input: unknown): Photo | undefined {
  if (!isBody(input)) {
    return undefined;
  }

  const { id, mime, width, height, createdAt, data } = input;
  const limit = sharedConfig.photo.maxSide;

  const id_ = validateId(id);

  if (
    !id_.ok ||
    mime !== sharedConfig.sync.photoMime ||
    !isWholeNumber(width, 1) ||
    !isWholeNumber(height, 1) ||
    width > limit ||
    height > limit ||
    !isWholeNumber(createdAt, 0) ||
    typeof data !== "string" ||
    // Not needed for correctness (the size of the decoded bytes is checked below): this only
    // refuses a huge text before a huge amount of memory is spent on decoding it.
    data.length > longestPhotoText
  ) {
    return undefined;
  }

  const bytes = decodeBase64(data);

  // A real picture fits the limit and starts like a JPEG file (which an empty one cannot).
  if (
    bytes === undefined ||
    bytes.length > sharedConfig.sync.maxPhotoBytes ||
    !looksLikeJpeg(bytes)
  ) {
    return undefined;
  }

  return {
    id: id_.value,
    mime,
    width,
    height,
    bytes: bytes.length,
    data: bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer,
    createdAt,
  };
}

/**
 * Checks the items of one list and keeps one per id: the one updated last (the first one if
 * they are equal). `check` returns the cleaned item, or nothing if it is not valid.
 */
function readList<T extends { id: string; updatedAt: number }>(
  list: unknown[],
  name: string,
  check: (item: unknown) => T | undefined,
): Result<T[], BackupError> {
  const kept = new Map<string, T>();

  for (const [index, raw] of list.entries()) {
    const item = check(raw);

    if (item === undefined) {
      return fail("BACKUP_INVALID", `${name}[${index}]`);
    }

    const earlier = kept.get(item.id);

    if (earlier === undefined || item.updatedAt > earlier.updatedAt) {
      kept.set(item.id, item);
    }
  }

  return { ok: true, value: [...kept.values()] };
}

/** The id an item says it has, for checking it against itself. */
const idOf = (raw: unknown): string =>
  isBody(raw) && typeof raw.id === "string" ? raw.id : "";

/**
 * Reads the text of a backup file. A file from outside is not trusted: it must be our format,
 * not from a newer app, and every place, record and photo in it must pass the same checks the
 * server applies, so a damaged or hand-made file cannot put wrong data into the app.
 */
export function parseBackup(text: string): Result<Backup, BackupError> {
  let file: unknown;

  try {
    file = JSON.parse(text);
  } catch {
    return fail("BACKUP_NOT_JSON");
  }

  if (!isBody(file) || file.format !== sharedConfig.backup.format) {
    return fail("BACKUP_NOT_OURS");
  }

  if (!isWholeNumber(file.version, 1)) {
    return fail("BACKUP_INVALID", "version");
  }

  if (file.version > sharedConfig.backup.version) {
    return fail("BACKUP_TOO_NEW");
  }

  const { places, records, photos, includesPhotos, createdAt } = file;

  if (!isWholeNumber(createdAt, 0)) {
    return fail("BACKUP_INVALID", "createdAt");
  }

  if (typeof includesPhotos !== "boolean") {
    return fail("BACKUP_INVALID", "includesPhotos");
  }

  for (const [name, list] of [
    ["places", places],
    ["records", records],
    ["photos", photos],
  ] as const) {
    if (!Array.isArray(list)) {
      return fail("BACKUP_INVALID", name);
    }
  }

  // A file that says it has no photos must not carry any.
  if (!includesPhotos && (photos as unknown[]).length > 0) {
    return fail("BACKUP_INVALID", "photos");
  }

  const readPlaces = readList(places as unknown[], "places", (raw) => {
    const checked = validatePlacePayload(raw, idOf(raw));

    return checked.ok ? checked.value : undefined;
  });

  if (!readPlaces.ok) {
    return readPlaces;
  }

  const readRecords = readList(records as unknown[], "records", (raw) => {
    const checked = validateRecordPayload(raw, idOf(raw));

    return checked.ok ? checked.value : undefined;
  });

  if (!readRecords.ok) {
    return readRecords;
  }

  const readPhotos: Photo[] = [];
  const seen = new Set<string>();

  for (const [index, raw] of (photos as unknown[]).entries()) {
    const photo = readPhoto(raw);

    if (photo === undefined) {
      return fail("BACKUP_INVALID", `photos[${index}]`);
    }

    // A photo never changes, so a repeated id is the same photo: keep the first.
    if (!seen.has(photo.id)) {
      seen.add(photo.id);
      readPhotos.push(photo);
    }
  }

  return {
    ok: true,
    value: {
      createdAt,
      includesPhotos,
      places: readPlaces.value,
      records: readRecords.value,
      photos: readPhotos,
    },
  };
}
