/** What the screen shows, worked out from data. No page elements and no wording choices here. */
import type { Photo } from "../../shared/domain/photos";
import type { PlaceFound } from "../../shared/domain/placeSearch";
import type { Found } from "../app/usecases";
import { texts } from "./messages";

export type ResultItem = {
  id: string;
  title: string;
  placeLabel: string;
  placePhotoId?: string;
  itemPhotoId?: string;
};
export type ResultsView =
  | { kind: "empty-store"; message: string }
  | { kind: "no-match"; message: string }
  | { kind: "list"; items: ResultItem[] };

/**
 * The save button is only usable when both fields have something besides spaces,
 * and, for a place that is not saved yet, when its photo has been taken.
 */
export function canSave(
  name: string,
  placeName: string,
  photo: { needsPlacePhoto: boolean; hasPlacePhoto: boolean } = {
    needsPlacePhoto: false,
    hasPlacePhoto: false,
  },
): boolean {
  if (name.trim() === "" || placeName.trim() === "") {
    return false;
  }
  return !photo.needsPlacePhoto || photo.hasPlacePhoto;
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

export type SearchMode = "item" | "place";

export function searchPlaceholder(mode: SearchMode): string {
  return mode === "item" ? texts.searchItem : texts.searchPlace;
}

export type PlaceResultItem = {
  id: string;
  name: string;
  photoId?: string;
  itemTitles: string[];
  /** Shown when nothing has been put in the place yet. */
  note?: string;
};
export type PlaceResultsView =
  | { kind: "empty-store"; message: string }
  | { kind: "no-match"; message: string }
  | { kind: "list"; items: PlaceResultItem[] };

/** What the results area shows when searching by place. `totalPlaces` tells "none saved" from "none matched". */
export function placeResultsView(
  found: PlaceFound[],
  totalPlaces: number,
): PlaceResultsView {
  if (found.length === 0) {
    return totalPlaces === 0
      ? { kind: "empty-store", message: texts.noPlacesYet }
      : { kind: "no-match", message: texts.noPlaceFound };
  }
  return {
    kind: "list",
    items: found.map(({ place, records }) => ({
      id: place.id,
      name: place.name,
      ...(place.photoId !== undefined && { photoId: place.photoId }),
      itemTitles: records.map((r) => r.name),
      ...(records.length === 0 && { note: texts.placeIsEmpty }),
    })),
  };
}

/**
 * What the results area should show.
 * `totalCount` is how many records exist in all, so "nothing stored yet" and "nothing matched" can be told apart.
 */
export function resultsView(found: Found[], totalCount: number): ResultsView {
  if (found.length === 0) {
    return totalCount === 0
      ? { kind: "empty-store", message: texts.noItemsYet }
      : { kind: "no-match", message: texts.noItemFound };
  }
  return {
    kind: "list",
    items: found.map((f) => ({
      id: f.record.id,
      title: f.record.name,
      placeLabel: f.place?.name ?? texts.placeMissing,
      ...(f.place?.photoId !== undefined && { placePhotoId: f.place.photoId }),
      ...(f.record.itemPhotoId !== undefined && {
        itemPhotoId: f.record.itemPhotoId,
      }),
    })),
  };
}
