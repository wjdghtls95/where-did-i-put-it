import { createPlace, type Place, samePlaceName } from "../domain/places";
import {
  type CreateRecordError,
  createRecord,
  type Deps,
  type ItemRecord,
  normalizeName,
  type Result,
  searchRecords,
} from "../domain/records";
import type { Repository } from "../storage/repository";

export type AddRecordError = CreateRecordError | "PLACE_NAME_TOO_LONG";
export type Found = { record: ItemRecord; place: Place | undefined };

export type App = {
  addRecord(input: {
    name: string;
    placeName: string;
    itemPhotoId?: string;
  }): Promise<Result<ItemRecord, AddRecordError>>;
  search(query: string): Promise<Found[]>;
};

export function createApp(repo: Repository, deps: Deps): App {
  return {
    async addRecord(input) {
      // Check everything before writing, so a rejected input leaves nothing behind.
      const name = normalizeName(input.name);
      if (!name.ok) {
        return { ok: false, error: name.error };
      }
      const placeName = normalizeName(input.placeName);
      if (!placeName.ok) {
        return {
          ok: false,
          error:
            placeName.error === "EMPTY"
              ? "PLACE_REQUIRED"
              : "PLACE_NAME_TOO_LONG",
        };
      }

      const existing = (await repo.listPlaces()).find((p) =>
        samePlaceName(p.name, placeName.value),
      );
      let newPlace: Place | undefined;
      if (!existing) {
        const created = createPlace({ name: placeName.value }, deps);
        if (!created.ok) {
          return { ok: false, error: created.error };
        }
        newPlace = created.value;
      }
      const place = existing ?? (newPlace as Place);

      const record = createRecord(
        {
          name: name.value,
          placeId: place.id,
          ...(input.itemPhotoId !== undefined && {
            itemPhotoId: input.itemPhotoId,
          }),
        },
        deps,
      );
      if (!record.ok) {
        return record;
      }
      await repo.saveBatch({
        ...(newPlace && { place: newPlace }),
        record: record.value,
      });
      return record;
    },

    async search(query) {
      const [records, places] = await Promise.all([
        repo.listRecords(),
        repo.listPlaces(),
      ]);
      const byId = new Map(places.map((p) => [p.id, p]));
      return searchRecords(records, query).map((record) => ({
        record,
        place: byId.get(record.placeId),
      }));
    },
  };
}
