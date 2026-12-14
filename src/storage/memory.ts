import type { Place } from "../domain/places";
import type { ItemRecord } from "../domain/records";
import type { Repository } from "./repository";

let memoryCounter = 0;

/** Keeps everything in memory. For tests and development; data is gone when the page closes. */
export function createMemoryRepository(): Repository {
  const records = new Map<string, ItemRecord>();
  const places = new Map<string, Place>();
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
    async listRecords() {
      return structuredClone([...records.values()]);
    },
    async listPlaces() {
      return structuredClone([...places.values()]);
    },
    async saveBatch({ place, record }) {
      if (place) {
        places.set(place.id, structuredClone(place));
      }
      records.set(record.id, structuredClone(record));
    },
    async close() {},
  };
}
