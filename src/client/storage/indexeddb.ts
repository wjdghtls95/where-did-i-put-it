import { withUpdatedAt } from "../../shared/domain/lifecycle";
import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";
import { StorageError, toStorageError } from "./errors";
import {
  applyChange,
  newOutboxEntry,
  type OutboxEntry,
  outboxKey,
  PHOTO_VERSION,
} from "./outbox";
import type { Repository } from "./repository";

const RECORDS = "records";
const PLACES = "places";
const PHOTOS = "photos";
const OUTBOX = "outbox";
const META = "meta";
// Version 1 had records and places. Version 2 added photos. Version 3 gives records and places
// an update time (and room for a deletion mark). Version 4 adds the outbox (what waits to be sent)
// and meta (small values of the sender). Older data is filled in when the database is opened.
const DB_VERSION = 4;
const OUTBOX_ADDED_IN = 4;

type MetaRow = { key: string; value: number | string };

/** Gives every item in the store that has no update time one, taken from its creation time. */
function fillUpdatedAt(store: IDBObjectStore): void {
  const cursorRequest = store.openCursor();
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) {
      return;
    }
    // An update time that is already there is kept by `withUpdatedAt`.
    cursor.update(
      withUpdatedAt(cursor.value as { createdAt: number; updatedAt?: number }),
    );
    cursor.continue();
  };
}

/** Queues every record or place that was saved before the outbox existed. */
function queueExisting(
  source: IDBObjectStore,
  outbox: IDBObjectStore,
  kind: "place" | "record",
): void {
  const cursorRequest = source.openCursor();
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) {
      return;
    }
    const item = withUpdatedAt(
      cursor.value as { id: string; createdAt: number; updatedAt?: number },
    );
    outbox.put(newOutboxEntry(kind, item.id, item.updatedAt));
    cursor.continue();
  };
}

/** Queues every stored photo. Only the keys are read, so the picture data is not loaded. */
function queueExistingPhotos(
  photos: IDBObjectStore,
  outbox: IDBObjectStore,
): void {
  const cursorRequest = photos.openKeyCursor();
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result;
    if (!cursor) {
      return;
    }
    outbox.put(
      newOutboxEntry("photo", String(cursor.primaryKey), PHOTO_VERSION),
    );
    cursor.continue();
  };
}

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
    // Runs for a new database and when an older one is opened: create only what is missing and
    // fill in what older versions did not store, so data saved by an older version is kept.
    req.onupgradeneeded = (event) => {
      const db = req.result;
      for (const store of [RECORDS, PLACES, PHOTOS]) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: "id" });
        }
      }
      for (const store of [OUTBOX, META]) {
        if (!db.objectStoreNames.contains(store)) {
          db.createObjectStore(store, { keyPath: "key" });
        }
      }
      const upgrade = req.transaction;
      if (upgrade) {
        fillUpdatedAt(upgrade.objectStore(RECORDS));
        fillUpdatedAt(upgrade.objectStore(PLACES));
        // Only when coming from a version without an outbox: what is stored must be sent once.
        if (event.oldVersion < OUTBOX_ADDED_IN) {
          const outbox = upgrade.objectStore(OUTBOX);
          queueExistingPhotos(upgrade.objectStore(PHOTOS), outbox);
          queueExisting(upgrade.objectStore(PLACES), outbox, "place");
          queueExisting(upgrade.objectStore(RECORDS), outbox, "record");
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

  /** Saves one item and its outbox entry in one transaction. */
  async function put(
    store: string,
    value: ItemRecord | Place | Photo,
    entry: OutboxEntry,
  ): Promise<void> {
    const tx = db.transaction([store, OUTBOX], "readwrite");
    tx.objectStore(store).put(value);
    tx.objectStore(OUTBOX).put(entry);
    await finished(tx);
  }
  function get<T>(store: string, id: string): Promise<T | undefined> {
    return request(db.transaction(store).objectStore(store).get(id));
  }
  function list<T>(store: string): Promise<T[]> {
    return request(db.transaction(store).objectStore(store).getAll());
  }

  /**
   * Looks at the entry of `key`, and if it is of `version`, lets `change` act on it. Written with
   * callbacks inside one transaction, so the check and the change cannot be split by another save.
   */
  function withEntry(
    key: string,
    version: number,
    change: (store: IDBObjectStore, entry: OutboxEntry) => void,
  ): Promise<boolean> {
    const tx = db.transaction(OUTBOX, "readwrite");
    const store = tx.objectStore(OUTBOX);
    let matched = false;
    const found = store.get(key);
    found.onsuccess = () => {
      const entry = found.result as OutboxEntry | undefined;
      if (entry !== undefined && entry.version === version) {
        matched = true;
        change(store, entry);
      }
    };
    return finished(tx).then(() => matched);
  }

  return {
    name: dbName,
    putRecord: (record) =>
      put(
        RECORDS,
        record,
        newOutboxEntry("record", record.id, record.updatedAt),
      ),
    putPlace: (place) =>
      put(PLACES, place, newOutboxEntry("place", place.id, place.updatedAt)),
    getRecord: (id) => get<ItemRecord>(RECORDS, id),
    getPlace: (id) => get<Place>(PLACES, id),
    getPhoto: (id) => get<Photo>(PHOTOS, id),
    listRecords: () => list<ItemRecord>(RECORDS),
    listPlaces: () => list<Place>(PLACES),
    listPhotos: () => list<Photo>(PHOTOS),
    async saveBatch({ place, record, photos = [], removePhotoIds = [] }) {
      // One transaction: everything is saved and queued, or nothing is.
      const tx = db.transaction([PHOTOS, PLACES, RECORDS, OUTBOX], "readwrite");
      const done = finished(tx);
      try {
        const outbox = tx.objectStore(OUTBOX);
        for (const photo of photos) {
          tx.objectStore(PHOTOS).put(photo);
          outbox.put(newOutboxEntry("photo", photo.id, PHOTO_VERSION));
        }
        if (place) {
          tx.objectStore(PLACES).put(place);
          outbox.put(newOutboxEntry("place", place.id, place.updatedAt));
        }
        if (record) {
          tx.objectStore(RECORDS).put(record);
          outbox.put(newOutboxEntry("record", record.id, record.updatedAt));
        }
        for (const id of removePhotoIds) {
          // An empty id is not a stored photo (and is not a valid key to look for).
          if (id !== "") {
            tx.objectStore(PHOTOS).delete(id);
            outbox.delete(outboxKey("photo", id));
          }
        }
      } catch (err) {
        // A put can throw at once (for example an item without an id). Without this abort,
        // the items written before it would still be committed.
        tx.abort();
        await done.catch(() => undefined);
        throw toStorageError(err);
      }
      await done;
    },
    listOutbox: () => list<OutboxEntry>(OUTBOX),
    removeOutbox: (key, version) =>
      withEntry(key, version, (store) => {
        store.delete(key);
      }),
    markOutbox: (key, version, change) =>
      withEntry(key, version, (store, entry) => {
        store.put(applyChange(entry, change));
      }),
    async getMeta(key) {
      const row = await get<MetaRow>(META, key);
      return row?.value;
    },
    async putMeta(key, value) {
      const tx = db.transaction(META, "readwrite");
      tx.objectStore(META).put({ key, value } satisfies MetaRow);
      await finished(tx);
    },
    async close() {
      db.close();
    },
  };
}
