import type { Repository } from "../storage/repository";

/**
 * Puts everything stored back in the queue to be sent: photos, places, records, deleted ones too.
 *
 * Needed when the phone starts sending to a different server: what was already sent to the old
 * one is not on the new one. Saving an item again through the repository queues it (at the
 * version of its last change) and changes nothing else about it. Returns how many were queued.
 */
export async function queueEverything(repo: Repository): Promise<number> {
  const [photos, places, records] = await Promise.all([
    repo.listPhotos(),
    repo.listPlaces(),
    repo.listRecords(),
  ]);

  // The same order the sender uses, so what a record points at is queued before it.
  for (const photo of photos) {
    await repo.saveBatch({ photos: [photo] });
  }

  for (const place of places) {
    await repo.saveBatch({ place });
  }

  for (const record of records) {
    await repo.saveBatch({ record });
  }

  return photos.length + places.length + records.length;
}
