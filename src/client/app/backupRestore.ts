import { buildBackup, withoutPhotoLink } from "../../shared/backup/build";
import type { Backup, BackupFile } from "../../shared/backup/format";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";
import type { Repository } from "../storage/repository";

export type ExportOptions = {
  /** False leaves the photos out, which makes a small file. */
  includePhotos: boolean;
  now: number;
};

/** What an import did, so the screen can tell the user. Counts are of items actually written. */
export type ImportSummary = {
  places: number;
  records: number;
  photos: number;
  /** Records dropped because the place they belong to is neither in the file nor stored. */
  skippedRecords: number;
};

/** Reads everything stored (deleted items too) and makes the contents of a backup file. */
export async function exportBackup(
  repo: Repository,
  options: ExportOptions,
): Promise<BackupFile> {
  // Photos are the big part of the data: without them in the file, they are not even read.
  const [places, records, photos] = await Promise.all([
    repo.listPlaces(),
    repo.listRecords(),
    options.includePhotos ? repo.listPhotos() : Promise.resolve([]),
  ]);

  return buildBackup({
    places,
    records,
    photos,
    includePhotos: options.includePhotos,
    now: options.now,
  });
}

/** True when the file's copy should be written: nothing stored yet, or the file's is strictly newer. */
const isNewer = (
  incoming: { updatedAt: number },
  stored?: { updatedAt: number },
) => stored === undefined || incoming.updatedAt > stored.updatedAt;

/**
 * The photos that something will point at once the file is in: of each place and record, the copy
 * that wins the merge. A file made before a deletion still holds the deleted item's photo, and
 * storing that would bring back what the person had removed.
 */
function linkedPhotoIds(
  backup: Backup,
  storedPlaces: ReadonlyMap<string, Place>,
  storedRecords: ReadonlyMap<string, ItemRecord>,
): Set<string> {
  const places = new Map(storedPlaces);
  for (const incoming of backup.places) {
    if (isNewer(incoming, places.get(incoming.id))) {
      places.set(incoming.id, incoming);
    }
  }
  const records = new Map(storedRecords);
  for (const incoming of backup.records) {
    // A record without its place is skipped, so its photo is not wanted.
    if (
      places.has(incoming.placeId) &&
      isNewer(incoming, records.get(incoming.id))
    ) {
      records.set(incoming.id, incoming);
    }
  }
  const ids = [
    ...[...places.values()].map((p) => p.photoId),
    ...[...records.values()].map((r) => r.itemPhotoId),
  ];

  return new Set(ids.filter((id): id is string => id !== undefined));
}

/**
 * Puts a backup into the stored data, merging by id: the copy updated last wins (the stored one
 * when equal), so importing the same file twice changes nothing the second time.
 *
 * Order is photos, then places, then records, so a run that stops half way never leaves a link
 * to something that was not written. Everything is written through the repository, so each item
 * is also queued to be sent. Update times are kept as they are, so the server can order them.
 */
export async function importBackup(
  repo: Repository,
  backup: Backup,
): Promise<ImportSummary> {
  const summary: ImportSummary = {
    places: 0,
    records: 0,
    photos: 0,
    skippedRecords: 0,
  };

  const storedPlaces = new Map((await repo.listPlaces()).map((p) => [p.id, p]));
  const storedRecords = new Map(
    (await repo.listRecords()).map((r) => [r.id, r]),
  );
  const wanted = linkedPhotoIds(backup, storedPlaces, storedRecords);

  // Photos never change, so one that is stored already is kept as it is.
  const storedPhotoIds = new Set((await repo.listPhotos()).map((p) => p.id));

  for (const photo of backup.photos) {
    if (wanted.has(photo.id) && !storedPhotoIds.has(photo.id)) {
      await repo.saveBatch({ photos: [photo] });
      storedPhotoIds.add(photo.id);
      summary.photos += 1;
    }
  }

  // A link is only kept when its photo exists now, so nothing points at a photo that is not there.
  const photoLinkKept = (id: string | undefined) =>
    id !== undefined && storedPhotoIds.has(id);

  for (const incoming of backup.places) {
    const stored = storedPlaces.get(incoming.id);

    if (!isNewer(incoming, stored)) {
      continue;
    }

    // A file made without photos has no links: the photo the device already has stays attached.
    const link =
      incoming.photoId ?? (backup.includesPhotos ? undefined : stored?.photoId);
    const place: Place = photoLinkKept(link)
      ? { ...incoming, photoId: link as string }
      : withoutPhotoLink(incoming, "photoId");

    await repo.saveBatch({ place });
    storedPlaces.set(place.id, place);
    summary.places += 1;
  }

  for (const incoming of backup.records) {
    // A record needs its place (even a deleted one), or it could never be shown.
    if (!storedPlaces.has(incoming.placeId)) {
      summary.skippedRecords += 1;
      continue;
    }

    const stored = storedRecords.get(incoming.id);

    if (!isNewer(incoming, stored)) {
      continue;
    }

    const link =
      incoming.itemPhotoId ??
      (backup.includesPhotos ? undefined : stored?.itemPhotoId);
    const record: ItemRecord = photoLinkKept(link)
      ? { ...incoming, itemPhotoId: link as string }
      : withoutPhotoLink(incoming, "itemPhotoId");

    await repo.saveBatch({ record });
    storedRecords.set(record.id, record);
    summary.records += 1;
  }

  return summary;
}
