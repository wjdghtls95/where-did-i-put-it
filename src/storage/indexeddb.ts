import type { Place } from "../domain/places";
import type { ItemRecord } from "../domain/records";
import { StorageError, toStorageError } from "./errors";
import type { Repository } from "./repository";

const RECORDS = "records";
const PLACES = "places";
const DB_VERSION = 1;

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
    req.onupgradeneeded = () => {
      req.result.createObjectStore(RECORDS, { keyPath: "id" });
      req.result.createObjectStore(PLACES, { keyPath: "id" });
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

  async function put(store: string, value: ItemRecord | Place): Promise<void> {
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
    listRecords: () => list<ItemRecord>(RECORDS),
    listPlaces: () => list<Place>(PLACES),
    async saveBatch({ place, record }) {
      // One transaction: either both are saved or neither.
      const tx = db.transaction([PLACES, RECORDS], "readwrite");
      if (place) {
        tx.objectStore(PLACES).put(place);
      }
      tx.objectStore(RECORDS).put(record);
      await finished(tx);
    },
    async close() {
      db.close();
    },
  };
}
