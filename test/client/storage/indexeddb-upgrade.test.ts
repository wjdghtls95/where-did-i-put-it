import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import { createIndexedDbRepository } from "../../../src/client/storage/indexeddb";

type OldItem = Record<string, unknown>;

/**
 * Creates a database the way an older version of the app did.
 * Version 1 had records and places; version 2 added photos; version 3 added `updatedAt`.
 */
function createOldDatabase(
  name: string,
  version: 1 | 2,
  places: OldItem[],
  records: OldItem[],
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

const oldPlace = { id: "p1", name: "서랍", createdAt: 1 };
const oldRecord = { id: "r1", name: "볼펜", placeId: "p1", createdAt: 2 };

describe("opening a database made by an older version of the app", () => {
  test("a version 1 database keeps its records and places, and can then store photos", async () => {
    await createOldDatabase("upgrade-v1", 1, [oldPlace], [oldRecord]);
    const repo = await createIndexedDbRepository("upgrade-v1");

    expect(await repo.getRecord("r1")).toMatchObject({ name: "볼펜" });
    expect(await repo.getPlace("p1")).toMatchObject({ name: "서랍" });

    await repo.saveBatch({
      record: {
        id: "r2",
        name: "여권",
        placeId: "p1",
        createdAt: 3,
        updatedAt: 3,
      },
      photos: [
        {
          id: "ph1",
          mime: "image/jpeg",
          width: 1,
          height: 1,
          bytes: 1,
          data: new Uint8Array([1]).buffer,
          createdAt: 3,
        },
      ],
    });
    expect((await repo.getPhoto("ph1"))?.mime).toBe("image/jpeg");
    expect((await repo.listRecords()).length).toBe(2);
  });

  test("old records and places get an update time equal to their creation time", async () => {
    await createOldDatabase("upgrade-v1-time", 1, [oldPlace], [oldRecord]);
    const repo = await createIndexedDbRepository("upgrade-v1-time");
    expect((await repo.getRecord("r1"))?.updatedAt).toBe(2);
    expect((await repo.getPlace("p1"))?.updatedAt).toBe(1);
  });

  test("a version 2 database is filled in the same way, and an update time that exists is kept", async () => {
    await createOldDatabase(
      "upgrade-v2",
      2,
      [oldPlace],
      [
        oldRecord,
        { id: "r9", name: "가위", placeId: "p1", createdAt: 5, updatedAt: 8 },
      ],
    );
    const repo = await createIndexedDbRepository("upgrade-v2");
    expect((await repo.getRecord("r1"))?.updatedAt).toBe(2);
    expect((await repo.getRecord("r9"))?.updatedAt).toBe(8);
    expect((await repo.getPlace("p1"))?.updatedAt).toBe(1);
    expect((await repo.listRecords()).length).toBe(2);
  });

  test("opening again changes nothing", async () => {
    await createOldDatabase("upgrade-again", 2, [oldPlace], [oldRecord]);
    const first = await createIndexedDbRepository("upgrade-again");
    const before = await first.listRecords();
    await first.close();
    const second = await createIndexedDbRepository("upgrade-again");
    expect(await second.listRecords()).toEqual(before);
  });
});
