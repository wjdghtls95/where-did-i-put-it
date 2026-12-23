import { describe, expect, test, vi } from "vitest";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import {
  connectWithLink,
  restoreConnection,
} from "../../../src/client/sync/connect";
import { saveConnection } from "../../../src/client/sync/connection";
import {
  type RemoteSink,
  type SinkResult,
  unconfiguredSink,
} from "../../../src/client/sync/sink";
import { createSwitchableSink } from "../../../src/client/sync/switchableSink";
import { createSyncer } from "../../../src/client/sync/syncer";

const CODE = "0123456789abcdef0123456789abcdef";
const TOKEN = "e".repeat(64);
const SERVER = "https://my-mac.example.ts.net:8443";
const OTHER = "https://other-mac.example.ts.net:8443";
const linkTo = (server: string) =>
  `#server=${encodeURIComponent(server)}&code=${CODE}`;

const accepted = (): SinkResult => ({ ok: true, outcome: "created" });

/** Long enough that the whole switch would be over by then, if it did not wait for the old server. */
const LATE_ANSWER_MS = 20;

/** A server that answers a send only when the test says so. */
function slowSink() {
  let finish: (result: SinkResult) => void = () => undefined;
  let started: () => void = () => undefined;
  const hasStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const sink: RemoteSink = {
    ...unconfiguredSink,
    isConfigured: () => true,
    putPlace: () => {
      started();

      return new Promise<SinkResult>((resolve) => {
        finish = resolve;
      });
    },
  };

  return {
    sink,
    hasStarted,
    finish: (r: SinkResult = accepted()) => finish(r),
  };
}

/** A phone that is sending to the first server, with one place waiting. */
async function sendingPhone() {
  const repo = createMemoryRepository();
  const old = slowSink();
  const sink = createSwitchableSink(old.sink);
  const syncer = createSyncer({
    repo,
    sink,
    now: () => 1,
    // A send never times out in these tests: the test decides when it ends.
    delay: () => new Promise<void>(() => undefined),
  });
  await repo.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 });
  await repo.putMeta("lastServer", SERVER);
  await saveConnection(repo, { server: SERVER, token: TOKEN, deviceId: "d-0" });

  const fresh: RemoteSink = {
    ...unconfiguredSink,
    isConfigured: () => true,
  };
  const fetch = vi.fn(
    async (_url: unknown, _init?: RequestInit) =>
      new Response(
        JSON.stringify({ token: TOKEN, deviceId: "d-1", apiVersion: 1 }),
        { status: 201 },
      ),
  );
  const deps = {
    repo,
    sink,
    fetch,
    makeSink: () => fresh,
    deviceName: "내 폰",
    idle: () => syncer.idle(),
  };

  return { repo, sink, syncer, old, deps };
}

describe("switching servers while a send to the old one is going on", () => {
  test("what the old server was just sent is still queued for the new one", async () => {
    const { repo, syncer, old, deps } = await sendingPhone();
    void syncer.flush();
    await old.hasStarted;

    const connecting = connectWithLink(deps, linkTo(OTHER));
    // The old server answers a moment later, after the switch has started: the answer arrives
    // after everything was queued again, which is the order that used to lose the new entry.
    setTimeout(() => old.finish(), LATE_ANSWER_MS);
    await connecting;
    // Let the old server's answer arrive and be handled, whenever it comes.
    await new Promise((resolve) => setTimeout(resolve, LATE_ANSWER_MS * 2));
    await syncer.idle();

    expect((await repo.listOutbox()).map((e) => e.key)).toEqual(["place:p1"]);
  });

  test("the new server's items are not sent to the old server in between", async () => {
    const { repo, sink, syncer, old, deps } = await sendingPhone();
    void syncer.flush();
    await old.hasStarted;
    let configuredWhenQueued: boolean | undefined;
    const save = repo.saveBatch.bind(repo);
    repo.saveBatch = async (batch) => {
      configuredWhenQueued ??= sink.isConfigured();

      return save(batch);
    };

    const connecting = connectWithLink(deps, linkTo(OTHER));
    setTimeout(() => old.finish(), LATE_ANSWER_MS);
    await connecting;

    // While everything was being queued again, nothing could be sent anywhere.
    expect(configuredWhenQueued).toBe(false);
    expect(sink.isConfigured()).toBe(true);
  });

  test("a refused pairing does not stop the sending to the old server", async () => {
    const { sink, deps } = await sendingPhone();
    deps.fetch.mockImplementation(
      async () => new Response("{}", { status: 401 }),
    );

    await connectWithLink(deps, linkTo(OTHER));

    expect(sink.isConfigured()).toBe(true);
  });

  test("when the new connection cannot be saved, the old one keeps sending", async () => {
    const { repo, sink, deps } = await sendingPhone();
    repo.putMeta = async () => {
      throw new Error("disk full");
    };
    deps.makeSink = () => ({ ...unconfiguredSink, isConfigured: () => true });

    await expect(connectWithLink(deps, linkTo(OTHER))).rejects.toThrow(
      "disk full",
    );

    expect(sink.isConfigured()).toBe(true);
  });
});

describe("a phone that was switched and shut down half way", () => {
  /** The new connection was saved, but the queue was not filled again before the app closed. */
  async function halfSwitched(lastServer: string | undefined) {
    const repo = createMemoryRepository();
    const sink = createSwitchableSink(unconfiguredSink);
    await repo.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 });
    for (const entry of await repo.listOutbox()) {
      await repo.removeOutbox(entry.key, entry.version);
    }
    if (lastServer !== undefined) {
      await repo.putMeta("lastServer", lastServer);
    }
    await saveConnection(repo, {
      server: OTHER,
      token: TOKEN,
      deviceId: "d-1",
    });

    return { repo, sink };
  }

  const makeSink = () => ({ ...unconfiguredSink, isConfigured: () => true });

  test("on the next start, fills the queue again for the server it is connected to", async () => {
    const { repo, sink } = await halfSwitched(SERVER);

    await restoreConnection(repo, sink, makeSink);

    expect((await repo.listOutbox()).map((e) => e.key)).toEqual(["place:p1"]);
  });

  test("and remembers that server, so the next start does not fill it again", async () => {
    const { repo, sink } = await halfSwitched(SERVER);
    await restoreConnection(repo, sink, makeSink);
    for (const entry of await repo.listOutbox()) {
      await repo.removeOutbox(entry.key, entry.version);
    }

    await restoreConnection(repo, sink, makeSink);

    expect(await repo.listOutbox()).toEqual([]);
  });

  test("does not fill the queue when it was already connected to that server", async () => {
    const { repo, sink } = await halfSwitched(OTHER);

    await restoreConnection(repo, sink, makeSink);

    expect(await repo.listOutbox()).toEqual([]);
  });

  test("does not fill the queue when no server was ever remembered", async () => {
    const { repo, sink } = await halfSwitched(undefined);

    await restoreConnection(repo, sink, makeSink);

    expect(await repo.listOutbox()).toEqual([]);
  });

  test("a stop in the middle of filling the queue is picked up again at the next start", async () => {
    const { repo, sink } = await halfSwitched(SERVER);
    const save = repo.saveBatch.bind(repo);
    repo.saveBatch = async () => {
      throw new Error("the app was closed");
    };

    await expect(restoreConnection(repo, sink, makeSink)).rejects.toThrow(
      "the app was closed",
    );
    // The next start: the same phone, now able to write.
    repo.saveBatch = save;
    await restoreConnection(repo, sink, makeSink);

    expect((await repo.listOutbox()).map((e) => e.key)).toEqual(["place:p1"]);
  });

  test("starts sending only after the queue is filled", async () => {
    const { repo, sink } = await halfSwitched(SERVER);
    let configuredWhenQueued: boolean | undefined;
    const save = repo.saveBatch.bind(repo);
    repo.saveBatch = async (batch) => {
      configuredWhenQueued ??= sink.isConfigured();

      return save(batch);
    };

    await restoreConnection(repo, sink, makeSink);

    expect(configuredWhenQueued).toBe(false);
    expect(sink.isConfigured()).toBe(true);
  });
});
