import { describe, expect, test } from "vitest";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import type { Repository } from "../../../src/client/storage/repository";
import {
  type RemoteSink,
  type SinkResult,
  sinkFailure,
} from "../../../src/client/sync/sink";
import { META_KEYS } from "../../../src/client/sync/status";
import { createSyncer } from "../../../src/client/sync/syncer";
import type { Photo } from "../../../src/shared/domain/photos";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

const photo = (id: string): Photo => ({
  id,
  mime: "image/jpeg",
  width: 1,
  height: 1,
  bytes: 1,
  data: new Uint8Array([1]).buffer,
  createdAt: 3,
});
const place = (id: string, updatedAt = 4): Place => ({
  id,
  name: "서랍",
  createdAt: 1,
  updatedAt,
});
const rec = (id: string, updatedAt = 5): ItemRecord => ({
  id,
  name: "볼펜",
  placeId: "p1",
  createdAt: 1,
  updatedAt,
});

const OK: SinkResult = { ok: true, outcome: "created" };

/** A sink that remembers what it was given and answers as the test tells it to. */
function fakeSink(
  answer: (kind: string, id: string) => SinkResult | Promise<SinkResult> = () =>
    OK,
  configured = true,
) {
  const calls: string[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const handle =
    (kind: string) =>
    async (item: { id: string }): Promise<SinkResult> => {
      calls.push(`${kind}:${item.id}`);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        return await answer(kind, item.id);
      } finally {
        inFlight -= 1;
      }
    };
  const sink: RemoteSink = {
    isConfigured: () => configured,
    putPhoto: handle("photo"),
    putPlace: handle("place"),
    putRecord: handle("record"),
  };
  return { sink, calls, maxInFlight: () => maxInFlight };
}

const neverEnds = () => new Promise<SinkResult>(() => undefined);

async function setup(
  sink: RemoteSink,
  options: { now?: () => number; delay?: (ms: number) => Promise<void> } = {},
) {
  const repo = createMemoryRepository();
  await repo.saveBatch({
    place: { ...place("p1"), photoId: "ph1" },
    record: { ...rec("r1"), itemPhotoId: "ph2" },
    photos: [photo("ph1"), photo("ph2")],
  });
  let clock = 1000;
  const syncer = createSyncer({
    repo,
    sink,
    now: options.now ?? (() => clock),
    delay: options.delay ?? (() => new Promise(() => undefined)),
  });
  return { repo, syncer, tick: (to: number) => (clock = to) };
}

describe("flush: the normal run", () => {
  test("sends photos first, then places, then records, and empties the outbox", async () => {
    const { sink, calls } = fakeSink();
    const { repo, syncer } = await setup(sink);
    const report = await syncer.flush();
    expect(calls).toEqual(["photo:ph1", "photo:ph2", "place:p1", "record:r1"]);
    expect(await repo.listOutbox()).toEqual([]);
    expect(report).toMatchObject({ state: "idle", sent: 4, remaining: 0 });
  });

  test("the order holds even when the outbox was filled the other way round", async () => {
    const { sink, calls } = fakeSink();
    const repo = createMemoryRepository();
    await repo.putRecord(rec("r1"));
    await repo.putPlace(place("p1"));
    await repo.saveBatch({ record: rec("r2"), photos: [photo("ph1")] });
    const syncer = createSyncer({
      repo,
      sink,
      now: () => 1,
      delay: () => new Promise(() => undefined),
    });
    await syncer.flush();
    expect(calls).toEqual(["photo:ph1", "place:p1", "record:r1", "record:r2"]);
  });

  test("the kind decides the order, not the id: a record named 'a' still goes after a photo named 'z'", async () => {
    const { sink, calls } = fakeSink();
    const repo = createMemoryRepository();
    await repo.putRecord(rec("a-record"));
    await repo.putPlace(place("b-place"));
    await repo.saveBatch({
      record: rec("c-record"),
      photos: [photo("z-photo")],
    });
    await createSyncer({
      repo,
      sink,
      now: () => 1,
      delay: () => new Promise(() => undefined),
    }).flush();
    expect(calls).toEqual([
      "photo:z-photo",
      "place:b-place",
      "record:a-record",
      "record:c-record",
    ]);
  });

  test("an item is read from the store at the moment it is sent", async () => {
    const seen: string[] = [];
    const repo = createMemoryRepository();
    await repo.putRecord({ ...rec("r1"), name: "옛 이름" });
    await repo.putRecord({ ...rec("r1", 9), name: "새 이름" });
    const sink: RemoteSink = {
      isConfigured: () => true,
      putPhoto: async () => OK,
      putPlace: async () => OK,
      putRecord: async (r) => {
        seen.push(r.name);
        return OK;
      },
    };
    await createSyncer({
      repo,
      sink,
      now: () => 1,
      delay: () => new Promise(() => undefined),
    }).flush();
    expect(seen).toEqual(["새 이름"]);
  });

  test("already-had and stale answers count as sent", async () => {
    const { sink } = fakeSink((kind) => ({
      ok: true,
      outcome: kind === "photo" ? "already-had" : "stale",
    }));
    const { repo, syncer } = await setup(sink);
    expect((await syncer.flush()).sent).toBe(4);
    expect(await repo.listOutbox()).toEqual([]);
  });

  test("an empty outbox sends nothing and reports idle", async () => {
    const { sink, calls } = fakeSink();
    const syncer = createSyncer({
      repo: createMemoryRepository(),
      sink,
      now: () => 1,
      delay: () => new Promise(() => undefined),
    });
    expect(await syncer.flush()).toMatchObject({ state: "idle", sent: 0 });
    expect(calls).toEqual([]);
  });
});

describe("flush: when the connection is not there", () => {
  test("without a configured sink nothing is tried and the outbox is untouched", async () => {
    const { sink, calls } = fakeSink(() => OK, false);
    const { repo, syncer } = await setup(sink);
    expect(await syncer.flush()).toMatchObject({
      state: "not-configured",
      sent: 0,
    });
    expect(calls).toEqual([]);
    expect((await repo.listOutbox()).every((e) => e.attempts === 0)).toBe(true);
  });

  test("offline stops at the first failure, keeps everything, and counts the try", async () => {
    const { sink, calls } = fakeSink(() => sinkFailure("offline"));
    const { repo, syncer } = await setup(sink);
    const report = await syncer.flush();
    expect(report).toMatchObject({ state: "offline", sent: 0, remaining: 4 });
    expect(calls).toEqual(["photo:ph1"]);
    const first = (await repo.listOutbox()).find((e) => e.key === "photo:ph1");
    expect(first).toMatchObject({
      attempts: 1,
      state: "pending",
      lastError: "OFFLINE",
    });
  });

  test("when the connection comes back the rest is sent, from where it stopped", async () => {
    let up = false;
    const { sink, calls } = fakeSink(() => (up ? OK : sinkFailure("offline")));
    const { repo, syncer } = await setup(sink);
    await syncer.flush();
    up = true;
    expect(await syncer.flush()).toMatchObject({ state: "idle", sent: 4 });
    expect(await repo.listOutbox()).toEqual([]);
    expect(calls.slice(1)).toEqual([
      "photo:ph1",
      "photo:ph2",
      "place:p1",
      "record:r1",
    ]);
  });

  test("a 401 stops the run and says pairing is needed, keeping everything", async () => {
    const { sink } = fakeSink(() => sinkFailure("unauthorized"));
    const { repo, syncer } = await setup(sink);
    expect(await syncer.flush()).toMatchObject({
      state: "needs-pairing",
      remaining: 4,
    });
    expect(
      (await repo.listOutbox()).find((e) => e.key === "photo:ph1")?.lastError,
    ).toBe("UNAUTHORIZED");
  });

  test("a sink that throws is treated like being offline, and the app does not crash", async () => {
    const { sink } = fakeSink(() => {
      throw new Error("boom");
    });
    const { repo, syncer } = await setup(sink);
    expect(await syncer.flush()).toMatchObject({
      state: "offline",
      remaining: 4,
    });
    expect(
      (await repo.listOutbox()).find((e) => e.key === "photo:ph1")?.lastError,
    ).toBe("EXCEPTION");
  });

  test("a sink that never answers is given up on after the time allowed", async () => {
    const { sink } = fakeSink(neverEnds);
    const timers: (() => void)[] = [];
    const { repo, syncer } = await setup(sink, {
      delay: () => new Promise<void>((resolve) => timers.push(resolve)),
    });
    const running = syncer.flush();
    await new Promise((r) => setTimeout(r, 10));
    for (const fire of timers) {
      fire();
    }
    expect(await running).toMatchObject({ state: "offline", remaining: 4 });
    expect(
      (await repo.listOutbox()).find((e) => e.key === "photo:ph1")?.lastError,
    ).toBe("TIMEOUT");
  });
});

describe("flush: when the server refuses an item", () => {
  test("a refused item is blocked and the rest still go", async () => {
    const { sink, calls } = fakeSink((kind) =>
      kind === "place" ? sinkFailure("rejected", "NAME_TOO_LONG") : OK,
    );
    const { repo, syncer } = await setup(sink);
    const report = await syncer.flush();
    expect(calls).toEqual(["photo:ph1", "photo:ph2", "place:p1", "record:r1"]);
    expect(report).toMatchObject({ state: "idle", sent: 3, blocked: 1 });
    expect(await repo.listOutbox()).toEqual([
      expect.objectContaining({
        key: "place:p1",
        state: "blocked",
        attempts: 1,
        lastError: "NAME_TOO_LONG",
      }),
    ]);
  });

  test("a blocked item is not tried again by the next run", async () => {
    const { sink, calls } = fakeSink(() =>
      sinkFailure("rejected", "INVALID_BODY"),
    );
    const { syncer } = await setup(sink);
    await syncer.flush();
    const before = calls.length;
    await syncer.flush();
    expect(calls.length).toBe(before);
  });

  test("retryBlocked makes blocked items pending again, with the tries reset", async () => {
    let refuse = true;
    const { sink } = fakeSink(() =>
      refuse ? sinkFailure("rejected", "INVALID_BODY") : OK,
    );
    const { repo, syncer } = await setup(sink);
    await syncer.flush();
    refuse = false;
    await syncer.retryBlocked();
    expect(
      (await repo.listOutbox()).every(
        (e) => e.state === "pending" && e.attempts === 0,
      ),
    ).toBe(true);
    expect(await syncer.flush()).toMatchObject({ sent: 4, blocked: 0 });
  });

  test("a 'missing reference' answer is not blocked: it waits and the run goes on", async () => {
    const { sink, calls } = fakeSink((kind) =>
      kind === "record" ? sinkFailure("retry", "MISSING_REFERENCE") : OK,
    );
    const { repo, syncer } = await setup(sink);
    const report = await syncer.flush();
    expect(calls).toHaveLength(4);
    expect(report).toMatchObject({
      state: "idle",
      sent: 3,
      blocked: 0,
      remaining: 1,
    });
    expect(await repo.listOutbox()).toEqual([
      expect.objectContaining({
        key: "record:r1",
        state: "pending",
        attempts: 1,
      }),
    ]);
  });
});

describe("flush: odd situations", () => {
  test("an item that is gone does not stop the ones after it", async () => {
    const { sink, calls } = fakeSink();
    const inner = createMemoryRepository();
    await inner.putRecord(rec("r0"));
    await inner.putRecord(rec("r1"));
    const repo: Repository = {
      ...inner,
      getRecord: async (id) => (id === "r0" ? undefined : inner.getRecord(id)),
    };
    const report = await createSyncer({
      repo,
      sink,
      now: () => 1,
      delay: () => new Promise(() => undefined),
    }).flush();
    expect(calls).toEqual(["record:r1"]);
    expect(report).toMatchObject({ sent: 1, skipped: 1, remaining: 0 });
  });

  test("an entry whose item is gone is dropped and the run goes on", async () => {
    const { sink, calls } = fakeSink();
    // The entry is there but the item it names is not in the store.
    const gone = createMemoryRepository();
    await gone.putRecord(rec("ghost"));
    const lost: Repository = {
      ...gone,
      getRecord: async () => undefined,
    };
    const run = createSyncer({
      repo: lost,
      sink,
      now: () => 1,
      delay: () => new Promise(() => undefined),
    });
    expect(await run.flush()).toMatchObject({
      sent: 0,
      skipped: 1,
      remaining: 0,
    });
    expect(await lost.listOutbox()).toEqual([]);
    expect(calls).toEqual([]);
  });

  test("an item saved again while it is being sent stays queued for the next run", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const { sink } = fakeSink(async (kind) => {
      if (kind === "record") {
        await gate;
      }
      return OK;
    });
    const { repo, syncer } = await setup(sink);
    const running = syncer.flush();
    await new Promise((r) => setTimeout(r, 10));
    await repo.putRecord(rec("r1", 99));
    release();
    await running;
    expect(await repo.listOutbox()).toEqual([
      expect.objectContaining({ key: "record:r1", version: 99, attempts: 0 }),
    ]);
  });

  test("two flushes at the same time send each item once", async () => {
    const { sink, calls } = fakeSink();
    const { syncer } = await setup(sink);
    const [a, b] = await Promise.all([syncer.flush(), syncer.flush()]);
    expect(calls).toHaveLength(4);
    expect(a).toEqual(b);
  });

  test("a request for a flush while one runs causes exactly one more run afterwards", async () => {
    const { sink, calls } = fakeSink();
    const { repo, syncer } = await setup(sink);
    const first = syncer.requestFlush();
    await repo.putRecord(rec("r2"));
    syncer.requestFlush();
    syncer.requestFlush();
    await first;
    await syncer.idle();
    expect(calls.filter((c) => c === "record:r2")).toHaveLength(1);
    expect(await repo.listOutbox()).toEqual([]);
  });

  test("five hundred waiting items are all sent in order, one at a time", async () => {
    const { sink, calls, maxInFlight } = fakeSink();
    const repo = createMemoryRepository();
    for (let i = 0; i < 500; i += 1) {
      await repo.putRecord(rec(`r${String(i).padStart(3, "0")}`));
    }
    const syncer = createSyncer({
      repo,
      sink,
      now: () => 1,
      delay: () => new Promise(() => undefined),
    });
    expect(await syncer.flush()).toMatchObject({ sent: 500, remaining: 0 });
    expect(calls[0]).toBe("record:r000");
    expect(calls[499]).toBe("record:r499");
    expect(maxInFlight()).toBe(1);
  });
});

describe("what is remembered about the last success", () => {
  test("the time of the last success and how long a record took are stored", async () => {
    const { sink } = fakeSink();
    const { repo, syncer, tick } = await setup(sink);
    tick(1000);
    await syncer.flush();
    expect(await repo.getMeta(META_KEYS.lastSuccessAt)).toBe(1000);
    // The record was updated at 5; it was received at 1000.
    expect(await repo.getMeta(META_KEYS.lastLatencyMs)).toBe(995);
  });

  test("a clock that runs behind never gives a negative time", async () => {
    const { sink } = fakeSink();
    const { repo, syncer, tick } = await setup(sink);
    tick(2);
    await syncer.flush();
    expect(await repo.getMeta(META_KEYS.lastLatencyMs)).toBe(0);
  });

  test("sending only a photo records the success time but no travel time", async () => {
    const { sink } = fakeSink();
    const repo = createMemoryRepository();
    await repo.saveBatch({ record: rec("r1"), photos: [photo("ph1")] });
    await repo.removeOutbox("record:r1", 5);
    const syncer = createSyncer({
      repo,
      sink,
      now: () => 1000,
      delay: () => new Promise(() => undefined),
    });
    await syncer.flush();
    expect(await repo.getMeta(META_KEYS.lastSuccessAt)).toBe(1000);
    expect(await repo.getMeta(META_KEYS.lastLatencyMs)).toBeUndefined();
  });

  test("a failed run does not change the last success", async () => {
    const { sink } = fakeSink(() => sinkFailure("offline"));
    const { repo, syncer } = await setup(sink);
    await syncer.flush();
    expect(await repo.getMeta(META_KEYS.lastSuccessAt)).toBeUndefined();
  });
});

describe("status", () => {
  test("counts waiting and blocked items and reports the last success", async () => {
    const { sink } = fakeSink((kind) =>
      kind === "place"
        ? sinkFailure("rejected", "X")
        : kind === "record"
          ? sinkFailure("offline")
          : OK,
    );
    const { syncer } = await setup(sink);
    await syncer.flush();
    expect(await syncer.status()).toMatchObject({
      configured: true,
      pending: 1,
      blocked: 1,
      state: "offline",
      lastSuccessAt: 1000,
    });
  });

  test("not configured is reported as such, with the waiting count", async () => {
    const { sink } = fakeSink(() => OK, false);
    const { syncer } = await setup(sink);
    expect(await syncer.status()).toMatchObject({
      configured: false,
      pending: 4,
      state: "not-configured",
    });
  });

  test("while a run is going on the state is syncing", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const { sink } = fakeSink(async () => {
      await gate;
      return OK;
    });
    const { syncer } = await setup(sink);
    const running = syncer.flush();
    await new Promise((r) => setTimeout(r, 10));
    expect((await syncer.status()).state).toBe("syncing");
    release();
    await running;
    expect((await syncer.status()).state).toBe("idle");
  });
});
