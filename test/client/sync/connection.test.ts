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

  test("a half-saved connection counts as none", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta("connection.server", connection.server);

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("a connection saved without its device id counts as none", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta("connection.server", connection.server);
    await repo.putMeta("connection.token", connection.token);
    await repo.putMeta("connection.deviceId", "");

    expect(await loadConnection(repo)).toBeUndefined();
  });

  test("clearing erases the token itself, not only the way to find it", async () => {
    const repo = createMemoryRepository();
    await saveConnection(repo, connection);

    await clearConnection(repo);

    expect(await repo.getMeta("connection.token")).toBe("");
    expect(await repo.getMeta("connection.server")).toBe("");
    expect(await repo.getMeta("connection.deviceId")).toBe("");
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
