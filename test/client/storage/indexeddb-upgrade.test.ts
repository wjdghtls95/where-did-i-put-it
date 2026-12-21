import "fake-indexeddb/auto";
import { describe, expect, test } from "vitest";
import { createIndexedDbRepository } from "../../../src/client/storage/indexeddb";

/** Creates a database the way the first version of the app did: records and places only. */
function createVersionOneDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore("records", { keyPath: "id" });
      open.result.createObjectStore("places", { keyPath: "id" });
    };
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(["records", "places"], "readwrite");
      tx.objectStore("places").put({ id: "p1", name: "서랍", createdAt: 1 });
      tx.objectStore("records").put({
        id: "r1",
        name: "볼펜",
        placeId: "p1",
        createdAt: 2,
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
    open.onerror = () => reject(open.error);
  });
}

describe("opening a database made by an older version of the app", () => {
  test("keeps the old records and places, and can then store photos", async () => {
    await createVersionOneDatabase("upgrade-test-db");
    const repo = await createIndexedDbRepository("upgrade-test-db");

    expect(await repo.getRecord("r1")).toMatchObject({ name: "볼펜" });
    expect(await repo.getPlace("p1")).toMatchObject({ name: "서랍" });

    await repo.saveBatch({
      record: { id: "r2", name: "여권", placeId: "p1", createdAt: 3 },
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
});
