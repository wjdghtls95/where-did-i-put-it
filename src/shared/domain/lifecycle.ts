/**
 * Records and places are never removed from the store when deleted: they get a deletion mark
 * (`deletedAt`). A later server can then learn about the deletion, and nothing is lost by mistake.
 */

/** True when the item has no deletion mark. */
export function isLive(item: { deletedAt?: number | undefined }): boolean {
  return item.deletedAt === undefined;
}

/**
 * Data saved before `updatedAt` existed has none; its last change is taken to be its creation.
 * Returns a new object and leaves the given one alone.
 */
export function withUpdatedAt<
  T extends { createdAt: number; updatedAt?: number },
>(item: T): T & { updatedAt: number } {
  return { ...item, updatedAt: item.updatedAt ?? item.createdAt };
}

/**
 * A deleted record keeps only what a later server needs to learn of the deletion (its id, place,
 * times and deletion mark). What the item was, its name and its photo, is forgotten, so neither
 * the device nor a backup file keeps it after the person deleted it.
 */
export type ForgettableRecord = {
  name: string;
  itemPhotoId?: string | undefined;
  deletedAt?: number | undefined;
};

/** True for a deleted record that still holds its name or its photo link. */
export function needsForgetting(
  record: ForgettableRecord,
  placeholderName: string,
): boolean {
  return (
    !isLive(record) &&
    (record.name !== placeholderName || record.itemPhotoId !== undefined)
  );
}

/** The record as it is kept after deletion: the placeholder name, no photo link. Others untouched. */
export function forgotten<T extends ForgettableRecord>(
  record: T,
  placeholderName: string,
): Omit<T, "itemPhotoId"> {
  const { itemPhotoId: _photo, ...rest } = record;

  return { ...rest, name: placeholderName };
}
