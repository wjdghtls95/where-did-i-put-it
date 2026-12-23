import { describe, expect, test, vi } from "vitest";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import { connectWithLink, disconnect } from "../../../src/client/sync/connect";
import { unconfiguredSink } from "../../../src/client/sync/sink";
import { createSwitchableSink } from "../../../src/client/sync/switchableSink";

const CODE = "0123456789abcdef0123456789abcdef";
const TOKEN = "e".repeat(64);
const SERVER = "https://my-mac.example.ts.net:8443";
const OTHER = "https://other-mac.example.ts.net:8443";
const linkTo = (server: string) =>
  `#server=${encodeURIComponent(server)}&code=${CODE}`;

/** A phone with one stored place, and a server that accepts every pairing. */
function setup() {
  const repo = createMemoryRepository();
  const sink = createSwitchableSink(unconfiguredSink);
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
    makeSink: () => ({ ...unconfiguredSink, isConfigured: () => true }),
    deviceName: "내 폰",
    idle: async () => undefined,
  };

  return { repo, sink, fetch, deps };
}

/** Pretends everything was sent: the queue is emptied. */
async function sendEverything(repo: ReturnType<typeof createMemoryRepository>) {
  for (const entry of await repo.listOutbox()) {
    await repo.removeOutbox(entry.key, entry.version);
  }
}

/** A phone that has sent everything to the first server: stored items, empty queue. */
async function phoneThatSentEverything() {
  const made = setup();
  await made.repo.putPlace({
    id: "p1",
    name: "서랍",
    createdAt: 1,
    updatedAt: 5,
  });
  await connectWithLink(made.deps, linkTo(SERVER));
  await sendEverything(made.repo);

  return made;
}

describe("connecting to a different server", () => {
  test("sends everything again to the new server, because it has none of it yet", async () => {
    const { deps, repo } = await phoneThatSentEverything();

    await connectWithLink(deps, linkTo(OTHER));

    expect((await repo.listOutbox()).map((e) => e.key)).toEqual(["place:p1"]);
  });

  test("a new pairing with the same server does not send everything again", async () => {
    const { deps, repo } = await phoneThatSentEverything();

    await connectWithLink(deps, linkTo(SERVER));

    expect(await repo.listOutbox()).toEqual([]);
  });

  test("the first pairing does not queue anything extra", async () => {
    const { deps, repo } = setup();
    await repo.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 });
    const before = await repo.listOutbox();

    await connectWithLink(deps, linkTo(SERVER));

    expect(await repo.listOutbox()).toEqual(before);
  });

  test("a refused pairing with another server queues nothing", async () => {
    const { deps, repo } = await phoneThatSentEverything();
    deps.fetch.mockImplementation(
      async () => new Response("{}", { status: 401 }),
    );

    await connectWithLink(deps, linkTo(OTHER));

    expect(await repo.listOutbox()).toEqual([]);
  });

  test("after disconnecting, another server still gets everything", async () => {
    const { deps, repo, sink } = await phoneThatSentEverything();
    await disconnect(repo, sink);

    await connectWithLink(deps, linkTo(OTHER));

    expect((await repo.listOutbox()).length).toBe(1);
  });

  test("after disconnecting, the same server again does not get everything twice", async () => {
    const { deps, repo, sink } = await phoneThatSentEverything();
    await disconnect(repo, sink);

    await connectWithLink(deps, linkTo(SERVER));

    expect(await repo.listOutbox()).toEqual([]);
  });

  test("going back to the first server after another one sends everything again to it", async () => {
    const { deps, repo } = await phoneThatSentEverything();
    await connectWithLink(deps, linkTo(OTHER));
    await sendEverything(repo);

    await connectWithLink(deps, linkTo(SERVER));

    expect((await repo.listOutbox()).length).toBe(1);
  });
});
