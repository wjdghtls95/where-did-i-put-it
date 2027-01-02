import { type NameRules, sharedConfig } from "../../shared/config";
import {
  forgotten,
  isLive,
  needsForgetting,
} from "../../shared/domain/lifecycle";
import type { Photo, PhotoInput } from "../../shared/domain/photos";
import { type PlaceFound, searchPlaces } from "../../shared/domain/placeSearch";
import {
  createPlace,
  type Place,
  samePlaceName,
} from "../../shared/domain/places";
import {
  type CreateRecordError,
  createRecord,
  type Deps,
  type ItemRecord,
  normalizeName,
  type Result,
  searchRecords,
} from "../../shared/domain/records";
import type { Repository } from "../storage/repository";

export type AddRecordError = CreateRecordError | "PLACE_NAME_TOO_LONG";
export type AddPlaceError = "PLACE_REQUIRED" | "PLACE_NAME_TOO_LONG";
export type SetPlacePhotoError = "PLACE_NOT_FOUND";
export type DeleteRecordError = "RECORD_NOT_FOUND";
export type MoveRecordError =
  | "RECORD_NOT_FOUND"
  | "PLACE_REQUIRED"
  | "PLACE_NAME_TOO_LONG"
  | "SAME_PLACE";
export type Found = { record: ItemRecord; place: Place | undefined };

export type AddRecordInput = {
  name: string;
  placeName: string;
  /** The saved place that was picked. Two places may share a name; this says which one. */
  placeId?: string;
  /** Used when the place is new, and ignored when it already exists. A place may have none. */
  placePhoto?: PhotoInput;
  itemPhoto?: PhotoInput;
};

export type App = {
  addRecord(input: AddRecordInput): Promise<Result<ItemRecord, AddRecordError>>;
  /**
   * Saves a place before anything is in it. A place of the same name (ignoring case and spacing)
   * is not made twice; it gets the photo when one is given.
   */
  addPlace(
    name: string,
    photo?: PhotoInput,
  ): Promise<Result<Place, AddPlaceError>>;
  /** Gives a place a photo, or a new one in place of the old. The place is changed and queued to be sent. */
  setPlacePhoto(
    placeId: string,
    photo: PhotoInput,
  ): Promise<Result<Place, SetPlacePhotoError>>;
  /**
   * Deletes an item: it gets a deletion mark and stops showing, and the change is queued to be
   * sent. The record stays (a later server must learn of the deletion) but forgets what the item
   * was: its name is replaced and its own photo is removed from the device. Its place and the
   * place's photo are not touched. An unknown or already deleted item is refused.
   */
  deleteRecord(
    recordId: string,
  ): Promise<Result<ItemRecord, DeleteRecordError>>;
  /**
   * Moves an item to the place with this name (ignoring case and spacing). A place that is not
   * saved yet is made, without a photo (one can be added from its card). The item keeps its name
   * and photo, the old place is left alone, and the change is queued to be sent. An unknown or
   * deleted item, a blank or too long name, and the place the item is already in are refused.
   */
  moveRecord(
    recordId: string,
    placeName: string,
    /** The saved place that was picked, when one was. */
    placeId?: string,
  ): Promise<Result<ItemRecord, MoveRecordError>>;
  /**
   * Cleans items that an older version deleted but left whole: each one forgets its name and loses
   * its photo, as a new deletion does. Live items are never touched, and a second run finds
   * nothing to do. Returns how many were cleaned.
   */
  forgetDeleted(): Promise<number>;
  /** True when a place with this name (ignoring case and spacing) is already saved. */
  placeExists(name: string): Promise<boolean>;
  search(query: string): Promise<Found[]>;
  /** Finds places by name, each with what was put there (for when you forgot what it was). */
  searchPlaces(query: string): Promise<PlaceFound[]>;
  /** The places used most recently, newest first, to offer as a quick choice when putting an item. */
  recentPlaces(limit: number): Promise<Place[]>;
};

export function createApp(
  repo: Repository,
  deps: Deps,
  rules: NameRules = sharedConfig.limits,
): App {
  function toPhoto(input: PhotoInput): Photo {
    return {
      id: deps.newId(),
      mime: input.mime,
      width: input.width,
      height: input.height,
      bytes: input.data.byteLength,
      data: input.data,
      createdAt: deps.now(),
    };
  }

  /** The saved place with this name. A deleted place is not reused: the same name makes a new place. */
  async function findLivePlace(name: string): Promise<Place | undefined> {
    return (await repo.listPlaces()).find(
      (p) => isLive(p) && samePlaceName(p.name, name),
    );
  }

  /** The picked place when it is still there, or else the one with this name. */
  async function findPlace(
    name: string,
    id: string | undefined,
  ): Promise<Place | undefined> {
    const picked = id === undefined ? undefined : await repo.getPlace(id);

    return picked && isLive(picked) ? picked : findLivePlace(name);
  }

  /** Puts a new photo on a saved place. The place is changed and queued to be sent. */
  async function putPhotoOn(place: Place, input: PhotoInput): Promise<Place> {
    const photo = toPhoto(input);
    // The update time must go up, or a server that already has this place would call it old news.
    const updated: Place = {
      ...place,
      photoId: photo.id,
      updatedAt: Math.max(deps.now(), place.updatedAt + 1),
    };
    await repo.saveBatch({ place: updated, photos: [photo] });
    return updated;
  }

  return {
    async addPlace(rawName, input) {
      const made = createPlace({ name: rawName }, deps, rules);
      if (!made.ok) {
        return {
          ok: false,
          error:
            made.error === "EMPTY" ? "PLACE_REQUIRED" : "PLACE_NAME_TOO_LONG",
        };
      }
      const existing = await findLivePlace(made.value.name);
      if (existing) {
        const place = input ? await putPhotoOn(existing, input) : existing;
        return { ok: true, value: place };
      }
      const photo = input ? toPhoto(input) : undefined;
      const place: Place = photo
        ? { ...made.value, photoId: photo.id }
        : made.value;
      await repo.saveBatch({ place, photos: photo ? [photo] : [] });
      return { ok: true, value: place };
    },

    async addRecord(input) {
      // Check everything before writing, so a rejected input leaves nothing behind.
      const name = normalizeName(input.name, rules);
      if (!name.ok) {
        return { ok: false, error: name.error };
      }
      const placeName = normalizeName(input.placeName, rules);
      if (!placeName.ok) {
        return {
          ok: false,
          error:
            placeName.error === "EMPTY"
              ? "PLACE_REQUIRED"
              : "PLACE_NAME_TOO_LONG",
        };
      }

      const existing = await findPlace(placeName.value, input.placeId);

      const photos: Photo[] = [];
      let newPlace: Place | undefined;
      if (!existing) {
        const created = createPlace({ name: placeName.value }, deps, rules);
        if (!created.ok) {
          return { ok: false, error: created.error };
        }
        newPlace = created.value;
        if (input.placePhoto) {
          const placePhoto = toPhoto(input.placePhoto);
          photos.push(placePhoto);
          newPlace = { ...created.value, photoId: placePhoto.id };
        }
      }
      const place = existing ?? (newPlace as Place);

      let itemPhotoId: string | undefined;
      if (input.itemPhoto) {
        const itemPhoto = toPhoto(input.itemPhoto);
        photos.push(itemPhoto);
        itemPhotoId = itemPhoto.id;
      }

      const record = createRecord(
        {
          name: name.value,
          placeId: place.id,
          ...(itemPhotoId !== undefined && { itemPhotoId }),
        },
        deps,
        rules,
      );
      if (!record.ok) {
        return record;
      }
      await repo.saveBatch({
        ...(newPlace && { place: newPlace }),
        record: record.value,
        photos,
      });
      return record;
    },

    async setPlacePhoto(placeId, input) {
      const place = await repo.getPlace(placeId);
      if (!place || !isLive(place)) {
        return { ok: false, error: "PLACE_NOT_FOUND" };
      }
      return { ok: true, value: await putPhotoOn(place, input) };
    },

    async deleteRecord(recordId) {
      const record = await repo.getRecord(recordId);
      if (!record || !isLive(record)) {
        return { ok: false, error: "RECORD_NOT_FOUND" };
      }
      // The update time must go up, or a server that already has this record would call it old news.
      const now = Math.max(deps.now(), record.updatedAt + 1);
      const deleted: ItemRecord = {
        ...forgotten(record, sharedConfig.deleted.placeholderName),
        deletedAt: now,
        updatedAt: now,
      };
      // The record and the removal of its photo are saved in one step, or neither is.
      await repo.saveBatch({
        record: deleted,
        removePhotoIds: record.itemPhotoId ? [record.itemPhotoId] : [],
      });
      return { ok: true, value: deleted };
    },

    async forgetDeleted() {
      const placeholder = sharedConfig.deleted.placeholderName;
      const stale = (await repo.listRecords()).filter((r) =>
        needsForgetting(r, placeholder),
      );
      for (const record of stale) {
        // Each one is its own step, so an interruption leaves some cleaned and none half done.
        const time = Math.max(
          deps.now(),
          (record.deletedAt ?? 0) + 1,
          record.updatedAt + 1,
        );
        await repo.saveBatch({
          record: { ...forgotten(record, placeholder), updatedAt: time },
          removePhotoIds: record.itemPhotoId ? [record.itemPhotoId] : [],
        });
      }
      return stale.length;
    },

    async moveRecord(recordId, rawPlaceName, placeId) {
      const record = await repo.getRecord(recordId);
      if (!record || !isLive(record)) {
        return { ok: false, error: "RECORD_NOT_FOUND" };
      }
      // Check everything before writing, so a refused move leaves nothing behind.
      const placeName = normalizeName(rawPlaceName, rules);
      if (!placeName.ok) {
        return {
          ok: false,
          error:
            placeName.error === "EMPTY"
              ? "PLACE_REQUIRED"
              : "PLACE_NAME_TOO_LONG",
        };
      }
      const existing = await findPlace(placeName.value, placeId);
      if (existing?.id === record.placeId) {
        return { ok: false, error: "SAME_PLACE" };
      }

      let newPlace: Place | undefined;
      if (!existing) {
        const created = createPlace({ name: placeName.value }, deps, rules);
        if (!created.ok) {
          return {
            ok: false,
            error:
              created.error === "EMPTY"
                ? "PLACE_REQUIRED"
                : "PLACE_NAME_TOO_LONG",
          };
        }
        newPlace = created.value;
      }
      const place = existing ?? (newPlace as Place);

      // The update time must go up, or a server that already has this item would call it old news.
      const moved: ItemRecord = {
        ...record,
        placeId: place.id,
        updatedAt: Math.max(deps.now(), record.updatedAt + 1),
      };
      await repo.saveBatch({
        ...(newPlace && { place: newPlace }),
        record: moved,
      });
      return { ok: true, value: moved };
    },

    async placeExists(name) {
      return (await repo.listPlaces()).some(
        (p) => isLive(p) && samePlaceName(p.name, name),
      );
    },

    async recentPlaces(limit) {
      if (limit <= 0) {
        return [];
      }
      const [places, records] = await Promise.all([
        repo.listPlaces(),
        repo.listRecords(),
      ]);
      // A place was "used" when something was last put in it; a deleted record does not count.
      const lastUse = new Map<string, number>();
      for (const record of records) {
        if (isLive(record)) {
          lastUse.set(
            record.placeId,
            Math.max(lastUse.get(record.placeId) ?? 0, record.createdAt),
          );
        }
      }
      const activity = (place: Place) =>
        Math.max(place.createdAt, lastUse.get(place.id) ?? 0);
      return places
        .filter(isLive)
        .sort(
          (a, b) => activity(b) - activity(a) || a.name.localeCompare(b.name),
        )
        .slice(0, limit);
    },

    async searchPlaces(query) {
      const [places, records] = await Promise.all([
        repo.listPlaces(),
        repo.listRecords(),
      ]);
      return searchPlaces(places, records, query);
    },

    async search(query) {
      const [records, places] = await Promise.all([
        repo.listRecords(),
        repo.listPlaces(),
      ]);
      // A record whose place was deleted shows as "place missing", not under the deleted place.
      const byId = new Map(places.filter(isLive).map((p) => [p.id, p]));
      return searchRecords(records, query).map((record) => ({
        record,
        place: byId.get(record.placeId),
      }));
    },
  };
}
