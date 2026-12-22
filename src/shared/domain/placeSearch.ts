import { isLive } from "./lifecycle";
import type { Place } from "./places";
import { type ItemRecord, squash } from "./records";

export type PlaceFound = { place: Place; records: ItemRecord[] };

/**
 * Finds places by name (part of the name, ignoring case and spacing), each with what was put there.
 * For when you remember where something is but not what it was. An empty query lists every place.
 * Deleted places are not found and deleted records are not listed.
 * Places and their records both come newest first. Does not change the given lists.
 */
export function searchPlaces(
  places: readonly Place[],
  records: readonly ItemRecord[],
  query: string,
): PlaceFound[] {
  const wanted = squash(query);
  return places
    .filter((p) => isLive(p) && squash(p.name).includes(wanted))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((place) => ({
      place,
      records: records
        .filter((r) => isLive(r) && r.placeId === place.id)
        .sort((a, b) => b.createdAt - a.createdAt),
    }));
}
