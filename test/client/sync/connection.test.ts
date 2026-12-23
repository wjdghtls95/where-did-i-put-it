import { describe, expect, test } from "vitest";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import {
  clearConnection,
  loadConnection,
  saveConnection,
} from "../../../src/client/sync/connection";

const connection = {
  server: "https://my-mac.example.ts.net:8443",
  token: "a".repeat(64),
  deviceId: "d-1234",
};

/** The one place the connection is kept (see `clientConfig.sync.connectionKey`). */
const KEY = "connection";

describe("the saved connection", () => {
  test("is nothing before the phone is paired", async () => {
    const repo = createMemoryRepository();

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("is what was saved, after saving", async () => {
    const repo = createMemoryRepository();

    await saveConnection(repo, connection);

    expect(await loadConnection(repo)).toEqual(connection);
  });

  test("a second pairing replaces the first", async () => {
    const repo = createMemoryRepository();
    await saveConnection(repo, connection);

    await saveConnection(repo, {
      ...connection,
      token: "b".repeat(64),
      deviceId: "d-9",
    });

    expect((await loadConnection(repo))?.deviceId).toBe("d-9");
  });

  test("is gone after it is cleared", async () => {
    const repo = createMemoryRepository();
    await saveConnection(repo, connection);

    await clearConnection(repo);

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("clearing when nothing is saved is fine", async () => {
    const repo = createMemoryRepository();

    await clearConnection(repo);

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("clearing erases the token itself, not only the way to find it", async () => {
    const repo = createMemoryRepository();
    await saveConnection(repo, connection);

    await clearConnection(repo);

    expect(await repo.getMeta(KEY)).toBe("");
  });

  test("is written in one step, so the server, token and device id can never be from different pairings", async () => {
    const repo = createMemoryRepository();
    const writes: string[] = [];
    const put = repo.putMeta.bind(repo);
    repo.putMeta = async (key, value) => {
      writes.push(key);

      return put(key, value);
    };

    await saveConnection(repo, connection);

    expect(writes).toEqual([KEY]);
  });

  test("when saving fails, the earlier connection is still the whole earlier connection", async () => {
    const repo = createMemoryRepository();
    await saveConnection(repo, connection);
    repo.putMeta = async () => {
      throw new Error("disk full");
    };

    await expect(
      saveConnection(repo, {
        server: "https://other.example.ts.net",
        token: "c".repeat(64),
        deviceId: "d-2",
      }),
    ).rejects.toThrow("disk full");

    expect(await loadConnection(repo)).toEqual(connection);
  });

  test.each([
    ["text that is not JSON", "not json"],
    ["JSON that is not an object", "[1,2]"],
    ["null", "null"],
    [
      "an object without a token",
      JSON.stringify({ server: connection.server, deviceId: "d" }),
    ],
    [
      "an object without a device id",
      JSON.stringify({ ...connection, deviceId: "" }),
    ],
    ["a token that is not text", JSON.stringify({ ...connection, token: 5 })],
    ["a number", "5"],
  ])("a stored value that is %s counts as none", async (_label, stored) => {
    const repo = createMemoryRepository();
    await repo.putMeta(KEY, stored);

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("a stored number counts as none", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta(KEY, 7);

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("extra fields in the stored value are not carried along", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta(KEY, JSON.stringify({ ...connection, extra: "x" }));

    expect(await loadConnection(repo)).toEqual(connection);
  });

  test("a saved server address that is no longer acceptable counts as none", async () => {
    const repo = createMemoryRepository();
    await saveConnection(repo, {
      ...connection,
      server: "http://evil.example",
    });

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("a token that could not be sent in a header counts as none", async () => {
    const repo = createMemoryRepository();
    await saveConnection(repo, { ...connection, token: "has space" });

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("pairing does not touch the sending state kept in the same place", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta("lastSuccessAt", 123);

    await saveConnection(repo, connection);
    await clearConnection(repo);

    expect(await repo.getMeta("lastSuccessAt")).toBe(123);
  });
});
