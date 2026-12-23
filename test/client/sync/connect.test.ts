import { describe, expect, test, vi } from "vitest";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import {
  connectWithLink,
  disconnect,
  restoreConnection,
} from "../../../src/client/sync/connect";
import {
  loadConnection,
  saveConnection,
} from "../../../src/client/sync/connection";
import {
  type RemoteSink,
  unconfiguredSink,
} from "../../../src/client/sync/sink";
import { createSwitchableSink } from "../../../src/client/sync/switchableSink";

const SERVER = "https://my-mac.example.ts.net:8443";
const CODE = "0123456789abcdef0123456789abcdef";
const TOKEN = "e".repeat(64);
const LINK = `https://phone.example.ts.net:9443/#server=${encodeURIComponent(SERVER)}&code=${CODE}`;

/** A sink that tells which connection it was made for. */
const sinkFor = (token: string): RemoteSink & { token: string } => ({
  ...unconfiguredSink,
  isConfigured: () => true,
  token,
});

function setup(
  answer: () => Response | Promise<Response> = () =>
    new Response(
      JSON.stringify({ token: TOKEN, deviceId: "d-1", apiVersion: 1 }),
      {
        status: 201,
      },
    ),
) {
  const repo = createMemoryRepository();
  const sink = createSwitchableSink(unconfiguredSink);
  const fetch = vi.fn(async (_url: unknown, _init?: RequestInit) => answer());
  const deps = {
    repo,
    sink,
    fetch,
    makeSink: (c: { token: string }) => sinkFor(c.token),
    deviceName: "내 폰",
    idle: async () => undefined,
  };

  return { repo, sink, fetch, deps };
}

describe("connectWithLink", () => {
  test("pairs, keeps the connection, and starts sending to that server", async () => {
    const { deps, repo, sink } = setup();

    const result = await connectWithLink(deps, LINK);

    expect(result).toEqual({
      ok: true,
      value: { server: SERVER, token: TOKEN, deviceId: "d-1" },
    });
    expect(await loadConnection(repo)).toEqual(result.ok ? result.value : null);
    expect(sink.isConfigured()).toBe(true);
  });

  test("sends the device name the screen gives", async () => {
    const { deps, fetch } = setup();

    await connectWithLink(deps, LINK);

    const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body));
    expect(body.name).toBe("내 폰");
  });

  test("a text that is not a link sends nothing and changes nothing", async () => {
    const { deps, fetch, sink, repo } = setup();

    const result = await connectWithLink(deps, "hello");

    expect(result).toEqual({ ok: false, error: "NOT_A_LINK" });
    expect(fetch).not.toHaveBeenCalled();
    expect(sink.isConfigured()).toBe(false);
    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("a rejected code keeps what was connected before", async () => {
    const { deps, repo, sink } = setup(
      () => new Response("{}", { status: 401 }),
    );
    await saveConnection(repo, {
      server: SERVER,
      token: "old",
      deviceId: "d-0",
    });
    sink.use(sinkFor("old"));

    const result = await connectWithLink(deps, LINK);

    expect(result).toEqual({ ok: false, error: "CODE_REJECTED" });
    expect((await loadConnection(repo))?.token).toBe("old");
    expect(
      (sink as unknown as { isConfigured(): boolean }).isConfigured(),
    ).toBe(true);
  });

  test("a server that cannot be reached changes nothing", async () => {
    const { deps, repo, sink } = setup(() => {
      throw new TypeError("offline");
    });

    const result = await connectWithLink(deps, LINK);

    expect(result).toEqual({ ok: false, error: "UNREACHABLE" });
    expect(sink.isConfigured()).toBe(false);
    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("when the connection cannot be saved, sending does not start", async () => {
    const { deps, repo, sink } = setup();
    repo.putMeta = async () => {
      throw new Error("disk full");
    };

    await expect(connectWithLink(deps, LINK)).rejects.toThrow("disk full");
    expect(sink.isConfigured()).toBe(false);
  });
});

describe("disconnect", () => {
  test("forgets the connection and stops sending", async () => {
    const { deps, repo, sink } = setup();
    await connectWithLink(deps, LINK);

    await disconnect(repo, sink);

    expect(await loadConnection(repo)).toBeUndefined();
    expect(sink.isConfigured()).toBe(false);
  });

  test("does not touch what is waiting to be sent", async () => {
    const { deps, repo, sink } = setup();
    await repo.putPlace({ id: "p", name: "서랍", createdAt: 1, updatedAt: 1 });
    await connectWithLink(deps, LINK);

    await disconnect(repo, sink);

    expect((await repo.listOutbox()).length).toBe(1);
  });
});

describe("restoreConnection", () => {
  test("starts sending to the saved server when the app opens", async () => {
    const { repo, sink } = setup();
    await saveConnection(repo, {
      server: SERVER,
      token: TOKEN,
      deviceId: "d-1",
    });

    const restored = await restoreConnection(repo, sink, (c) =>
      sinkFor(c.token),
    );

    expect(restored?.deviceId).toBe("d-1");
    expect(sink.isConfigured()).toBe(true);
  });

  test("stays not configured when nothing is saved", async () => {
    const { repo, sink } = setup();

    const restored = await restoreConnection(repo, sink, (c) =>
      sinkFor(c.token),
    );

    expect(restored).toBeUndefined();
    expect(sink.isConfigured()).toBe(false);
  });
});
