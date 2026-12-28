import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";
import {
  applyChange,
  newOutboxEntry,
  type OutboxEntry,
  outboxKey,
  PHOTO_VERSION,
} from "./outbox";
import type { Repository } from "./repository";

let memoryCounter = 0;

const hasId = (value: { id?: unknown }) =>
  typeof value.id === "string" && value.id !== "";

/** Keeps everything in memory. For tests and development; data is gone when the page closes. */
export function createMemoryRepository(): Repository {
  const records = new Map<string, ItemRecord>();
  const places = new Map<string, Place>();
  const photos = new Map<string, Photo>();
  const outbox = new Map<string, OutboxEntry>();
  const meta = new Map<string, number | string>();

  const queue = (entry: OutboxEntry) => outbox.set(entry.key, entry);

  return {
    name: `memory-${++memoryCounter}`,
    async putRecord(record) {
      records.set(record.id, structuredClone(record));
      queue(newOutboxEntry("record", record.id, record.updatedAt));
    },
    async putPlace(place) {
      places.set(place.id, structuredClone(place));
      queue(newOutboxEntry("place", place.id, place.updatedAt));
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
    async saveBatch({
      place,
      record,
      photos: batchPhotos = [],
      removePhotoIds = [],
    }) {
      // Check everything first, so a bad item leaves nothing half saved (like a transaction would).
      const all = [
        ...(record ? [record] : []),
        ...(place ? [place] : []),
        ...batchPhotos,
      ];
      if (!all.every(hasId)) {
        throw new Error("every saved item needs an id");
      }
      for (const photo of batchPhotos) {
        photos.set(photo.id, structuredClone(photo));
        queue(newOutboxEntry("photo", photo.id, PHOTO_VERSION));
      }
      if (place) {
        places.set(place.id, structuredClone(place));
        queue(newOutboxEntry("place", place.id, place.updatedAt));
      }
      if (record) {
        records.set(record.id, structuredClone(record));
        queue(newOutboxEntry("record", record.id, record.updatedAt));
      }
      for (const id of removePhotoIds) {
        photos.delete(id);
        outbox.delete(outboxKey("photo", id));
      }
    },
    async listOutbox() {
      return structuredClone([...outbox.values()]);
    },
    async removeOutbox(key, version) {
      if (outbox.get(key)?.version !== version) {
        return false;
      }
      return outbox.delete(key);
    },
    async markOutbox(key, version, change) {
      const entry = outbox.get(key);
      if (entry === undefined || entry.version !== version) {
        return false;
      }
      outbox.set(key, applyChange(entry, change));
      return true;
    },
    async getMeta(key) {
      return meta.get(key);
    },
    async putMeta(key, value) {
      meta.set(key, value);
    },
    async close() {},
  };
}
