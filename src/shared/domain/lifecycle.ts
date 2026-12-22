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
