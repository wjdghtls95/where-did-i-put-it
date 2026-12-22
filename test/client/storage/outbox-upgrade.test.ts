import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import { createIndexedDbRepository } from "../../../src/client/storage/indexeddb";
import { PHOTO_VERSION } from "../../../src/client/storage/outbox";

type Item = Record<string, unknown>;

/** Builds a database the way version 3 of the app left it: three stores, update times present. */
function createV3Database(
  name: string,
  data: { photos?: Item[]; places?: Item[]; records?: Item[] },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 3);
    open.onupgradeneeded = () => {
      for (const store of ["records", "places", "photos"]) {
        open.result.createObjectStore(store, { keyPath: "id" });
      }
    };
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(["records", "places", "photos"], "readwrite");
      for (const photo of data.photos ?? []) {
        tx.objectStore("photos").put(photo);
      }
      for (const place of data.places ?? []) {
        tx.objectStore("places").put(place);
      }
      for (const record of data.records ?? []) {
        tx.objectStore("records").put(record);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    open.onerror = () => reject(open.error);
  });
}

const photo = (id: string) => ({
  id,
  mime: "image/jpeg",
  width: 1,
  height: 1,
  bytes: 1,
  data: new Uint8Array([7]).buffer,
  createdAt: 3,
});

describe("opening a version 3 database", () => {
  test("everything already stored is queued once, with the item's own version, and the data is untouched", async () => {
    await createV3Database("outbox-up-v3", {
      photos: [photo("ph1")],
      places: [
        { id: "p1", name: "서랍", createdAt: 1, updatedAt: 4, photoId: "ph1" },
      ],
      records: [
        { id: "r1", name: "볼펜", placeId: "p1", createdAt: 2, updatedAt: 9 },
      ],
    });
    const repo = await createIndexedDbRepository("outbox-up-v3");
    const entries = [...(await repo.listOutbox())].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
    expect(entries.map((e) => [e.key, e.version, e.attempts, e.state])).toEqual(
      [
        ["photo:ph1", PHOTO_VERSION, 0, "pending"],
        ["place:p1", 4, 0, "pending"],
        ["record:r1", 9, 0, "pending"],
      ],
    );
    expect((await repo.getPhoto("ph1"))?.data).toEqual(photo("ph1").data);
    expect((await repo.getRecord("r1"))?.name).toBe("볼펜");
  });

  test("opening again does not queue again what was already sent", async () => {
    await createV3Database("outbox-up-again", {
      records: [
        { id: "r1", name: "볼펜", placeId: "p1", createdAt: 2, updatedAt: 2 },
      ],
    });
    const first = await createIndexedDbRepository("outbox-up-again");
    expect(await first.removeOutbox("record:r1", 2)).toBe(true);
    await first.close();
    const second = await createIndexedDbRepository("outbox-up-again");
    expect(await second.listOutbox()).toEqual([]);
  });

  test("an empty version 3 database gets an empty outbox", async () => {
    await createV3Database("outbox-up-empty", {});
    const repo = await createIndexedDbRepository("outbox-up-empty");
    expect(await repo.listOutbox()).toEqual([]);
  });

  test("five hundred stored photos are all queued", async () => {
    await createV3Database("outbox-up-many", {
      photos: Array.from({ length: 500 }, (_, i) => photo(`ph${i}`)),
    });
    const repo = await createIndexedDbRepository("outbox-up-many");
    expect((await repo.listOutbox()).length).toBe(500);
  });
});

describe("opening a database older than version 3", () => {
  function createOld(
    name: string,
    version: 1 | 2,
    places: Item[],
    records: Item[],
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(name, version);
      open.onupgradeneeded = () => {
        open.result.createObjectStore("records", { keyPath: "id" });
        open.result.createObjectStore("places", { keyPath: "id" });
        if (version === 2) {
          open.result.createObjectStore("photos", { keyPath: "id" });
        }
      };
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(["records", "places"], "readwrite");
        for (const place of places) {
          tx.objectStore("places").put(place);
        }
        for (const record of records) {
          tx.objectStore("records").put(record);
        }
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      open.onerror = () => reject(open.error);
    });
  }

  test("a version 1 database goes straight to 4: its items are queued with version = creation time", async () => {
    await createOld(
      "outbox-up-v1",
      1,
      [{ id: "p1", name: "서랍", createdAt: 1 }],
      [{ id: "r1", name: "볼펜", placeId: "p1", createdAt: 2 }],
    );
    const repo = await createIndexedDbRepository("outbox-up-v1");
    const entries = [...(await repo.listOutbox())].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
    expect(entries.map((e) => [e.key, e.version])).toEqual([
      ["place:p1", 1],
      ["record:r1", 2],
    ]);
  });

  test("a version 2 database keeps an update time that already exists as the version", async () => {
    await createOld(
      "outbox-up-v2",
      2,
      [],
      [{ id: "r9", name: "가위", placeId: "p1", createdAt: 5, updatedAt: 8 }],
    );
    const repo = await createIndexedDbRepository("outbox-up-v2");
    expect((await repo.listOutbox())[0]).toMatchObject({
      key: "record:r9",
      version: 8,
    });
  });
});
