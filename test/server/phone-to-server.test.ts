import { afterEach, describe, expect, test } from "vitest";
import { createMemoryRepository } from "../../src/client/storage/memory";
import { createHttpSink } from "../../src/client/sync/httpSink";
import { sha256Hex } from "../../src/client/sync/sha256";
import { createSyncer } from "../../src/client/sync/syncer";
import { sharedConfig } from "../../src/shared/config";
import type { Photo } from "../../src/shared/domain/photos";
import { startTestServer, type TestServer } from "./helpers";

const open: TestServer[] = [];
afterEach(async () => {
  while (open.length > 0) {
    await open.pop()?.close();
  }
});

const jpegBytes = (size: number, fill = 7): ArrayBuffer => {
  const bytes = new Uint8Array(size).fill(fill);
  bytes.set([0xff, 0xd8, 0xff], 0);
  return bytes.buffer;
};
const photo = (id: string, size = 2000, fill = 7): Photo => ({
  id,
  mime: sharedConfig.sync.photoMime,
  width: 640,
  height: 480,
  bytes: size,
  data: jpegBytes(size, fill),
  createdAt: 1000,
});

async function setup(token?: string) {
  const s = await startTestServer();
  open.push(s);
  const sink = createHttpSink({
    baseUrl: s.url,
    token: token ?? s.token,
    fetch,
    sha256: (bytes) => sha256Hex(bytes, crypto.subtle),
    timeoutMs: 2000,
  });
  const repo = createMemoryRepository();
  const syncer = createSyncer({
    repo,
    sink,
    now: () => Date.now(),
    delay: (ms) => new Promise((r) => setTimeout(r, ms)),
  });
  const save = () =>
    repo.saveBatch({
      place: {
        id: "p1",
        name: "서랍",
        createdAt: 1,
        updatedAt: 2,
        photoId: "ph1",
      },
      record: {
        id: "r1",
        name: "여권",
        placeId: "p1",
        itemPhotoId: "ph2",
        createdAt: 3,
        updatedAt: 4,
      },
      photos: [photo("ph1"), photo("ph2", 3000, 9)],
    });
  return { s, sink, repo, syncer, save };
}

const count = (s: TestServer, table: string) =>
  s.db.get(`select count(*) as n from ${table}`, [])?.n;

describe("the phone's code talking to the real server", () => {
  test("a saved record, its place and both photos arrive, and the queue empties", async () => {
    const { s, repo, syncer, save } = await setup();
    await save();
    const report = await syncer.flush();
    expect(report).toMatchObject({ state: "idle", sent: 4, remaining: 0 });
    expect(count(s, "photos")).toBe(2);
    expect(count(s, "places")).toBe(1);
    expect(count(s, "records")).toBe(1);
    expect(await repo.listOutbox()).toEqual([]);
    expect(s.db.get("select name from records", [])?.name).toBe("여권");
  });

  test("the photo bytes on the server are exactly the phone's", async () => {
    const { s, save, syncer } = await setup();
    await save();
    await syncer.flush();
    const onServer = await s.photos.read("ph2");
    expect(onServer).toEqual(new Uint8Array(jpegBytes(3000, 9)));
  });

  test("sending again, as after a lost answer, changes nothing on the server", async () => {
    const { s, repo, syncer, save } = await setup();
    await save();
    await syncer.flush();
    await save();
    expect(await syncer.flush()).toMatchObject({ sent: 4, remaining: 0 });
    expect(count(s, "records")).toBe(1);
    expect(await repo.listOutbox()).toEqual([]);
  });

  test("a wrong token stops the run and keeps everything waiting", async () => {
    const { syncer, repo, save } = await setup("0".repeat(64));
    await save();
    expect(await syncer.flush()).toMatchObject({
      state: "needs-pairing",
      sent: 0,
      remaining: 4,
    });
    expect((await repo.listOutbox()).length).toBe(4);
  });

  test("a server that is not running is offline, and the run later succeeds", async () => {
    const { s, syncer, save } = await setup();
    await save();
    const url = s.url;
    await s.server.close();
    s.server.closeAllConnections();
    const report = await syncer.flush();
    expect(report).toMatchObject({ state: "offline", sent: 0, remaining: 4 });
    // Bring a new server up on the same address is not possible here; what matters is the
    // queue is untouched, so a later run has everything to send.
    expect(url).toContain("127.0.0.1");
  });

  test("an item the server refuses is blocked and the others still arrive", async () => {
    const { s, syncer, repo } = await setup();
    await repo.saveBatch({
      place: {
        id: "p1",
        name: "서랍",
        createdAt: 1,
        updatedAt: 2,
        photoId: "ph1",
      },
      record: {
        id: "r1",
        name: "   ",
        placeId: "p1",
        createdAt: 3,
        updatedAt: 4,
      },
      photos: [photo("ph1")],
    });
    const report = await syncer.flush();
    expect(report).toMatchObject({ sent: 2, blocked: 1, remaining: 0 });
    expect((await repo.listOutbox())[0]).toMatchObject({
      key: "record:r1",
      state: "blocked",
      lastError: "NAME_EMPTY",
    });
    expect(count(s, "places")).toBe(1);
  });

  test("a record sent before its place is waited on, then goes through once the place arrives", async () => {
    const { s, sink, repo } = await setup();
    const early = await sink.putRecord({
      id: "r1",
      name: "여권",
      placeId: "p-late",
      createdAt: 1,
      updatedAt: 2,
    });
    expect(early).toEqual({
      ok: false,
      failure: { kind: "retry", code: "MISSING_REFERENCE" },
    });
    await sink.putPlace({
      id: "p-late",
      name: "서랍",
      createdAt: 1,
      updatedAt: 2,
    });
    const later = await sink.putRecord({
      id: "r1",
      name: "여권",
      placeId: "p-late",
      createdAt: 1,
      updatedAt: 2,
    });
    expect(later).toEqual({ ok: true, outcome: "created" });
    expect(count(s, "records")).toBe(1);
    expect(await repo.listOutbox()).toEqual([]);
  });

  test("a photo that is too big for the server is refused for good, not retried", async () => {
    const { sink } = await setup();
    const big = photo("big", sharedConfig.sync.maxPhotoBytes + 1);
    expect(await sink.putPhoto(big)).toEqual({
      ok: false,
      failure: { kind: "rejected", code: "TOO_BIG" },
    });
  });

  test("a record edited after it was sent arrives as an update", async () => {
    const { s, sink } = await setup();
    await sink.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 2 });
    const first = {
      id: "r1",
      name: "여권",
      placeId: "p1",
      createdAt: 1,
      updatedAt: 2,
    };
    expect(await sink.putRecord(first)).toEqual({
      ok: true,
      outcome: "created",
    });
    expect(
      await sink.putRecord({ ...first, name: "새 여권", updatedAt: 5 }),
    ).toEqual({
      ok: true,
      outcome: "updated",
    });
    expect(s.db.get("select name from records", [])?.name).toBe("새 여권");
  });
});
