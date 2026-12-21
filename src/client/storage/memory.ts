import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";
import type { Repository } from "./repository";

let memoryCounter = 0;

const hasId = (value: { id?: unknown }) =>
  typeof value.id === "string" && value.id !== "";

/** Keeps everything in memory. For tests and development; data is gone when the page closes. */
export function createMemoryRepository(): Repository {
  const records = new Map<string, ItemRecord>();
  const places = new Map<string, Place>();
  const photos = new Map<string, Photo>();
  return {
    name: `memory-${++memoryCounter}`,
    async putRecord(record) {
      records.set(record.id, structuredClone(record));
    },
    async putPlace(place) {
      places.set(place.id, structuredClone(place));
    },
    async getRecord(id) {
      return structuredClone(records.get(id));
    },
    async getPlace(id) {
      return structuredClone(places.get(id));
    },
    async getPhoto(id) {
      return structuredClone(photos.get(id));
    },
    async listRecords() {
      return structuredClone([...records.values()]);
    },
    async listPlaces() {
      return structuredClone([...places.values()]);
    },
    async listPhotos() {
      return structuredClone([...photos.values()]);
    },
    async saveBatch({ place, record, photos: batchPhotos = [] }) {
      // Check everything first, so a bad item leaves nothing half saved (like a transaction would).
      const all = [record, ...(place ? [place] : []), ...batchPhotos];
      if (!all.every(hasId)) {
        throw new Error("every saved item needs an id");
      }
      for (const photo of batchPhotos) {
        photos.set(photo.id, structuredClone(photo));
      }
      if (place) {
        places.set(place.id, structuredClone(place));
      }
      records.set(record.id, structuredClone(record));
    },
    async close() {},
  };
}
