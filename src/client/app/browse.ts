// What the three reading screens show (first screen, one place, one thing), worked out from the
// stored data. Nothing here touches the page.

import { isLive } from "../../shared/domain/lifecycle";
import type { Place } from "../../shared/domain/places";
import {
  type ItemRecord,
  searchRecords,
  squash,
} from "../../shared/domain/records";
import type { AddStep } from "./addFlow";

/** One thing in a list or a grid. */
export type ItemCard = {
  id: string;
  name: string;
  createdAt: number;
  /** Missing when the place it was put in is gone. */
  placeName?: string;
  /** Its own photo, or else the photo of its place. */
  coverPhotoId?: string;
};

export type PlaceCard = {
  id: string;
  name: string;
  photoId?: string;
  count: number;
};

export type HomeView =
  | { kind: "empty" }
  | { kind: "browse"; places: PlaceCard[]; recent: ItemCard[] }
  | { kind: "results"; items: ItemCard[] }
  | { kind: "no-match" };

export type ItemView = {
  id: string;
  name: string;
  createdAt: number;
  placeId?: string;
  placeName?: string;
  placePhotoId?: string;
  itemPhotoId?: string;
  /** The other things in the same place. */
  others: ItemCard[];
};

export type PlaceView = {
  id: string;
  name: string;
  photoId?: string;
  items: ItemCard[];
};

/** Which screen is open. */
export type Screen =
  | { screen: "home" }
  | { screen: "add"; step: AddStep }
  | { screen: "settings" }
  | { screen: "places" }
  | { screen: "item"; id: string }
  | { screen: "place"; id: string };

function livePlaces(places: readonly Place[]): Map<string, Place> {
  return new Map(places.filter(isLive).map((p) => [p.id, p]));
}

function toCard(record: ItemRecord, byId: Map<string, Place>): ItemCard {
  const place = byId.get(record.placeId);
  const cover = record.itemPhotoId ?? place?.photoId;

  return {
    id: record.id,
    name: record.name,
    createdAt: record.createdAt,
    ...(place !== undefined && { placeName: place.name }),
    ...(cover !== undefined && { coverPhotoId: cover }),
  };
}

/** Places, the one used most recently first. */
function placeCards(
  records: readonly ItemRecord[],
  byId: Map<string, Place>,
): PlaceCard[] {
  const live = records.filter(isLive);

  return [...byId.values()]
    .map((place) => {
      const inside = live.filter((r) => r.placeId === place.id);

      return {
        place,
        count: inside.length,
        // A move changes `updatedAt`, so a place an old thing was just moved into counts as used now.
        used: Math.max(place.createdAt, ...inside.map((r) => r.updatedAt)),
      };
    })
    .sort((a, b) => b.used - a.used)
    .map(({ place, count }) => ({
      id: place.id,
      name: place.name,
      count,
      ...(place.photoId !== undefined && { photoId: place.photoId }),
    }));
}

/**
 * The first screen. With nothing typed it browses (places and recent things); with words typed it
 * lists the things whose own name or place name has them.
 */
export function homeView(
  places: readonly Place[],
  records: readonly ItemRecord[],
  query: string,
): HomeView {
  const byId = livePlaces(places);
  const newest = searchRecords(records, "");
  const wanted = squash(query);

  if (wanted === "") {
    return byId.size === 0 && newest.length === 0
      ? { kind: "empty" }
      : {
          kind: "browse",
          places: placeCards(records, byId),
          recent: newest.map((r) => toCard(r, byId)),
        };
  }

  const items = newest
    .filter(
      (r) =>
        squash(r.name).includes(wanted) ||
        squash(byId.get(r.placeId)?.name ?? "").includes(wanted),
    )
    .map((r) => toCard(r, byId));

  return items.length === 0 ? { kind: "no-match" } : { kind: "results", items };
}

/** One thing, or nothing when it is unknown or deleted. */
export function itemView(
  places: readonly Place[],
  records: readonly ItemRecord[],
  id: string,
): ItemView | undefined {
  const byId = livePlaces(places);
  const record = records.find((r) => r.id === id && isLive(r));
  if (!record) {
    return undefined;
  }

  const place = byId.get(record.placeId);
  const others = place
    ? searchRecords(records, "")
        .filter((r) => r.placeId === place.id && r.id !== id)
        .map((r) => toCard(r, byId))
    : [];

  return {
    id: record.id,
    name: record.name,
    createdAt: record.createdAt,
    ...(place !== undefined && { placeId: place.id, placeName: place.name }),
    ...(place?.photoId !== undefined && { placePhotoId: place.photoId }),
    ...(record.itemPhotoId !== undefined && {
      itemPhotoId: record.itemPhotoId,
    }),
    others,
  };
}

/** One place and what is in it, or nothing when it is unknown or deleted. */
export function placeView(
  places: readonly Place[],
  records: readonly ItemRecord[],
  id: string,
): PlaceView | undefined {
  const byId = livePlaces(places);
  const place = byId.get(id);
  if (!place) {
    return undefined;
  }

  return {
    id: place.id,
    name: place.name,
    ...(place.photoId !== undefined && { photoId: place.photoId }),
    items: searchRecords(records, "")
      .filter((r) => r.placeId === id)
      .map((r) => toCard(r, byId)),
  };
}

/** Reads the screen back from what the browser kept in its history; anything odd is the first one. */
export function readScreen(state: unknown): Screen {
  if (typeof state === "object" && state !== null) {
    const { screen, id } = state as { screen?: unknown; id?: unknown };
    if (screen === "settings" || screen === "places") {
      return { screen };
    }
    if (screen === "add") {
      const { step } = state as { step?: unknown };
      return {
        screen,
        step: step === "new" || step === "what" ? step : "where",
      };
    }
    if (
      (screen === "item" || screen === "place") &&
      typeof id === "string" &&
      id !== ""
    ) {
      return { screen, id };
    }
  }

  return { screen: "home" };
}

/** The places to choose from, the one used most recently first. */
export function placeChoices(
  places: readonly Place[],
  records: readonly ItemRecord[],
): PlaceCard[] {
  return placeCards(records, livePlaces(places));
}

/** The places a thing can be moved to, with the one it is in now marked. */
export function moveChoices(
  places: readonly Place[],
  records: readonly ItemRecord[],
  recordId: string,
): (PlaceCard & { current: boolean })[] {
  const now = records.find((r) => r.id === recordId && isLive(r))?.placeId;

  return placeChoices(places, records).map((c) => ({
    ...c,
    current: c.id === now,
  }));
}

/** How many screens were opened on top of the first one, as kept in the browser's history. */
export function readDepth(state: unknown): number {
  const depth = (state as { depth?: unknown } | null | undefined)?.depth;

  return typeof depth === "number" && Number.isInteger(depth) && depth > 0
    ? depth
    : 0;
}

/** True when both are the same screen of the same thing, so there is nothing to draw anew. */
export function sameScreen(a: Screen, b: Screen): boolean {
  return (
    a.screen === b.screen &&
    ("id" in a ? a.id : "") === ("id" in b ? b.id : "") &&
    ("step" in a ? a.step : "") === ("step" in b ? b.step : "")
  );
}

/** The first few of a row of `room` tiles; when more do not fit, the last tile counts the rest. */
export function overflow<T>(
  items: readonly T[],
  room: number,
): { shown: T[]; rest: number } {
  if (items.length <= room) {
    return { shown: [...items], rest: 0 };
  }
  const shown = items.slice(0, room - 1);

  return { shown, rest: items.length - shown.length };
}

/** How many things and places are saved, deleted ones left out. */
export function savedCounts(
  places: readonly Place[],
  records: readonly ItemRecord[],
): { things: number; places: number } {
  return {
    things: records.filter(isLive).length,
    places: places.filter(isLive).length,
  };
}

/** The picture to blur behind the first screen: the first one it shows, or nothing. */
export function backdropPhotoId(view: HomeView): string | undefined {
  if (view.kind === "browse") {
    return view.places.find((place) => place.photoId)?.photoId;
  }
  if (view.kind === "results") {
    return view.items.find((item) => item.coverPhotoId)?.coverPhotoId;
  }

  return undefined;
}
