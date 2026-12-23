import { describe, expect, test } from "vitest";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import { queueEverything } from "../../../src/client/sync/requeue";

const photo = (id: string) => ({
  id,
  mime: "image/jpeg",
  width: 1,
  height: 1,
  bytes: 1,
  data: new Uint8Array([1]).buffer,
  createdAt: 1,
});

/** Pretends everything was already sent: the queue is empty. */
async function emptyQueue(repo: ReturnType<typeof createMemoryRepository>) {
  for (const entry of await repo.listOutbox()) {
    await repo.removeOutbox(entry.key, entry.version);
  }
}

describe("queueEverything", () => {
  test("puts every stored place, record and photo back in the queue after it was emptied", async () => {
    const repo = createMemoryRepository();
    await repo.saveBatch({
      place: { id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 },
      record: {
        id: "r1",
        name: "볼펜",
        placeId: "p1",
        createdAt: 1,
        updatedAt: 7,
      },
      photos: [photo("ph1")],
    });
    await emptyQueue(repo);
    expect(await repo.listOutbox()).toEqual([]);

    const queued = await queueEverything(repo);

    expect(queued).toBe(3);
    expect((await repo.listOutbox()).map((e) => e.key).sort()).toEqual([
      "photo:ph1",
      "place:p1",
      "record:r1",
    ]);
  });

  test("queues deleted items too, so the new server learns of the deletion", async () => {
    const repo = createMemoryRepository();
    await repo.putRecord({
      id: "r1",
      name: "볼펜",
      placeId: "p1",
      createdAt: 1,
      updatedAt: 9,
      deletedAt: 9,
    });
    await emptyQueue(repo);

    await queueEverything(repo);

    expect((await repo.listOutbox()).map((e) => e.key)).toEqual(["record:r1"]);
  });

  test("leaves the stored items themselves unchanged, update times included", async () => {
    const repo = createMemoryRepository();
    const place = { id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 };
    await repo.putPlace(place);
    await emptyQueue(repo);

    await queueEverything(repo);

    expect(await repo.getPlace("p1")).toEqual(place);
  });

  test("queues each item at the version of its last change", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 });
    await emptyQueue(repo);

    await queueEverything(repo);

    const [entry] = await repo.listOutbox();
    expect(entry?.version).toBe(5);
  });

  test("running it twice leaves the same queue", async () => {
    const repo = createMemoryRepository();
    await repo.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 });
    await emptyQueue(repo);

    await queueEverything(repo);
    const first = await repo.listOutbox();
    await queueEverything(repo);

    expect(await repo.listOutbox()).toEqual(first);
  });

  test("an empty store queues nothing", async () => {
    const repo = createMemoryRepository();

    expect(await queueEverything(repo)).toBe(0);
    expect(await repo.listOutbox()).toEqual([]);
  });
});
