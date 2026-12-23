import { describe, expect, test } from "vitest";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import {
  restoreConnection,
  restoreConnectionSafely,
} from "../../../src/client/sync/connect";
import { saveConnection } from "../../../src/client/sync/connection";
import { unconfiguredSink } from "../../../src/client/sync/sink";
import { createSwitchableSink } from "../../../src/client/sync/switchableSink";
import { connectionStatusMessage } from "../../../src/client/ui/messages";

const SERVER = "https://my-mac.example.ts.net:8443";
const OTHER = "https://other-mac.example.ts.net:8443";
const connection = { server: SERVER, token: "e".repeat(64), deviceId: "d-1" };
const makeSink = () => ({ ...unconfiguredSink, isConfigured: () => true });

/** A phone that was paired, with one place stored. */
async function pairedPhone(lastServer: string | null = SERVER) {
  const repo = createMemoryRepository();
  const sink = createSwitchableSink(unconfiguredSink);
  await repo.putPlace({ id: "p1", name: "서랍", createdAt: 1, updatedAt: 5 });
  await saveConnection(repo, connection);
  if (lastServer !== null) {
    await repo.putMeta("lastServer", lastServer);
  }

  return { repo, sink };
}

describe("restoreConnectionSafely", () => {
  test("says it is connected, and sends to the saved server", async () => {
    const { repo, sink } = await pairedPhone();

    expect(await restoreConnectionSafely(repo, sink, makeSink)).toBe(
      "connected",
    );
    expect(sink.isConfigured()).toBe(true);
  });

  test("says there is nothing to restore for a phone that was never paired", async () => {
    const repo = createMemoryRepository();
    const sink = createSwitchableSink(unconfiguredSink);

    expect(await restoreConnectionSafely(repo, sink, makeSink)).toBe("none");
    expect(sink.isConfigured()).toBe(false);
  });

  test("still returns when the store cannot be written, and sends nothing", async () => {
    const { repo, sink } = await pairedPhone(OTHER);
    repo.saveBatch = async () => {
      throw new Error("storage is full");
    };

    const result = await restoreConnectionSafely(repo, sink, makeSink);

    expect(result).toBe("failed");
    expect(sink.isConfigured()).toBe(false);
  });

  test("still returns when the saved connection cannot be read", async () => {
    const { repo, sink } = await pairedPhone();
    repo.getMeta = async () => {
      throw new Error("storage is gone");
    };

    expect(await restoreConnectionSafely(repo, sink, makeSink)).toBe("failed");
    expect(sink.isConfigured()).toBe(false);
  });

  test("still returns when remembering the server fails", async () => {
    const { repo, sink } = await pairedPhone(null);
    repo.putMeta = async () => {
      throw new Error("storage is full");
    };

    expect(await restoreConnectionSafely(repo, sink, makeSink)).toBe("failed");
  });
});

describe("restoreConnection when the server is already the remembered one", () => {
  test("writes nothing at the start, so a full store cannot stop a phone that has nothing to do", async () => {
    const { repo, sink } = await pairedPhone(SERVER);
    let writes = 0;
    const put = repo.putMeta.bind(repo);
    repo.putMeta = async (key, value) => {
      writes += 1;

      return put(key, value);
    };

    await restoreConnection(repo, sink, makeSink);

    expect(writes).toBe(0);
  });

  test("a phone that works with a full store still sends", async () => {
    const { repo, sink } = await pairedPhone(SERVER);
    repo.putMeta = async () => {
      throw new Error("storage is full");
    };
    repo.saveBatch = async () => {
      throw new Error("storage is full");
    };

    expect(await restoreConnectionSafely(repo, sink, makeSink)).toBe(
      "connected",
    );
    expect(sink.isConfigured()).toBe(true);
  });

  test("a server that was never remembered is remembered now", async () => {
    const { repo, sink } = await pairedPhone(null);

    await restoreConnection(repo, sink, makeSink);

    expect(await repo.getMeta("lastServer")).toBe(SERVER);
  });
});

describe("the connection line when sending could not be prepared", () => {
  test("says so, and says what to do", () => {
    const message = connectionStatusMessage(connection, true);

    expect(message).toContain("준비하지 못했어요");
  });

  test("still says which computer the phone is paired with", () => {
    expect(connectionStatusMessage(connection, true)).toContain(
      "my-mac.example.ts.net",
    );
  });

  test("says nothing extra when all is well", () => {
    expect(connectionStatusMessage(connection, false)).not.toContain(
      "준비하지 못했어요",
    );
    expect(connectionStatusMessage(connection)).not.toContain(
      "준비하지 못했어요",
    );
  });

  test("says nothing about it when the phone is not paired", () => {
    expect(connectionStatusMessage(undefined, false)).toContain("연결 안 됨");
  });
});
