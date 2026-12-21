import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";
import { StorageError, toStorageError } from "./errors";
import type { Repository } from "./repository";

const RECORDS = "records";
const PLACES = "places";
const PHOTOS = "photos";
// Version 1 had records and places. Version 2 adds photos.
const DB_VERSION = 2;

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(toStorageError(req.error));
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(toStorageError(tx.error));
    tx.onabort = () => reject(toStorageError(tx.error));
  });
}

function open(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new StorageError("UNAVAILABLE"));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(dbName, DB_VERSION);
    } catch (err) {
      reject(toStorageError(err));
      return;
    }
    // Runs for a new database and when an older one is opened: create only what is missing,
    // so records saved by an older version are kept.
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const store of [RECORDS, PLACES, PHOTOS]) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: "id" });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(toStorageError(req.error));
    req.onblocked = () => reject(new StorageError("UNAVAILABLE"));
  });
}

export async function createIndexedDbRepository(
  dbName: string,
): Promise<Repository> {
  const db = await open(dbName);

  async function put(
    store: string,
    value: ItemRecord | Place | Photo,
  ): Promise<void> {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    await finished(tx);
  }
  function get<T>(store: string, id: string): Promise<T | undefined> {
    return request(db.transaction(store).objectStore(store).get(id));
  }
  function list<T>(store: string): Promise<T[]> {
    return request(db.transaction(store).objectStore(store).getAll());
  }

  return {
    name: dbName,
    putRecord: (record) => put(RECORDS, record),
    putPlace: (place) => put(PLACES, place),
    getRecord: (id) => get<ItemRecord>(RECORDS, id),
    getPlace: (id) => get<Place>(PLACES, id),
    getPhoto: (id) => get<Photo>(PHOTOS, id),
    listRecords: () => list<ItemRecord>(RECORDS),
    listPlaces: () => list<Place>(PLACES),
    listPhotos: () => list<Photo>(PHOTOS),
    async saveBatch({ place, record, photos = [] }) {
      // One transaction: everything is saved or nothing is.
      const tx = db.transaction([PHOTOS, PLACES, RECORDS], "readwrite");
      const done = finished(tx);
      try {
        for (const photo of photos) {
          tx.objectStore(PHOTOS).put(photo);
        }
        if (place) {
          tx.objectStore(PLACES).put(place);
        }
        tx.objectStore(RECORDS).put(record);
      } catch (err) {
        // A put can throw at once (for example an item without an id). Without this abort,
        // the items written before it would still be committed.
        tx.abort();
        await done.catch(() => undefined);
        throw toStorageError(err);
      }
      await done;
    },
    async close() {
      db.close();
    },
  };
}
