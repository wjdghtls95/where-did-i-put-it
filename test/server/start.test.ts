import { existsSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createDevice } from "../../src/server/auth";
import { serverDefaults } from "../../src/server/config";
import { openDatabase } from "../../src/server/db";
import {
  DB_FILE_NAME,
  PHOTO_FOLDER_NAME,
  startServer,
} from "../../src/server/start";
import { sharedConfig } from "../../src/shared/config";
import { jpeg, ORIGIN, photoHeaders, placeBody } from "./helpers";

const { env: names } = serverDefaults;

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = (probe.address() as { port: number }).port;
      probe.close(() => resolve(port));
    });
  });

const envFor = async (dataDir: string) => ({
  [names.dataDir]: dataDir,
  [names.port]: String(await freePort()),
  [names.allowedOrigin]: ORIGIN,
});

const silent = { write: () => undefined };

describe("startServer", () => {
  test("a bad setting starts nothing and creates no folders", async () => {
    const dataDir = join(mkdtempSync(join(tmpdir(), "wdip-start-")), "data");
    const result = await startServer(
      { [names.dataDir]: dataDir, [names.port]: "x" },
      silent,
    );
    expect(result.ok).toBe(false);
    expect(existsSync(dataDir)).toBe(false);
  });

  test("a good setting makes the folder private, creates the database, and answers 401 to a stranger", async () => {
    const dataDir = join(mkdtempSync(join(tmpdir(), "wdip-start-")), "data");
    const env = await envFor(dataDir);
    const result = await startServer(env, silent);
    if (!result.ok) {
      throw new Error("should have started");
    }
    try {
      expect(existsSync(join(dataDir, DB_FILE_NAME))).toBe(true);
      expect(statSync(dataDir).mode & 0o777).toBe(0o700);
      const res = await fetch(`http://127.0.0.1:${result.value.port}/ping`);
      expect(res.status).toBe(401);
    } finally {
      await result.value.close();
    }
  });

  test("what was saved is still there after a restart, and a device made before still works", async () => {
    const dataDir = join(mkdtempSync(join(tmpdir(), "wdip-start-")), "data");
    const env = await envFor(dataDir);

    // First run: make a device by hand (pairing comes in a later step), then save a photo and a place.
    const first = await startServer(env, silent);
    if (!first.ok) {
      throw new Error("should have started");
    }
    const db = openDatabase(join(dataDir, DB_FILE_NAME));
    const device = createDevice(db, "phone", {
      randomBytes: (n) => new Uint8Array(n).fill(9),
      now: () => 1,
    });
    db.close();
    const auth = { authorization: `Bearer ${device.token}` };
    const bytes = jpeg(300);
    const put = await fetch(
      `http://127.0.0.1:${first.value.port}/photos/ph-1`,
      {
        method: "PUT",
        headers: { ...auth, ...photoHeaders(bytes) },
        body: bytes,
      },
    );
    expect(put.status).toBe(201);
    await first.value.close();

    // Second run on the same folder.
    const second = await startServer(await envFor(dataDir), silent);
    if (!second.ok) {
      throw new Error("should have started again");
    }
    try {
      const url = `http://127.0.0.1:${second.value.port}`;
      const again = await fetch(`${url}/photos/ph-1`, {
        method: "PUT",
        headers: { ...auth, ...photoHeaders(bytes) },
        body: bytes,
      });
      expect(again.status).toBe(200);
      expect(existsSync(join(dataDir, PHOTO_FOLDER_NAME, "ph-1.jpg"))).toBe(
        true,
      );
      const place = await fetch(`${url}/places/p-1`, {
        method: "PUT",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify(placeBody({ photoId: "ph-1" })),
      });
      expect(place.status).toBe(201);
    } finally {
      await second.value.close();
    }
  });

  test("a data folder path that is a file is a clear error, not a crash", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wdip-start-"));
    const file = join(dir, "afile");
    writeFileSync(file, "x");
    await expect(startServer(await envFor(file), silent)).rejects.toThrow();
  });

  test("the log lines go to the writer it was given, as JSON, and say when it started", async () => {
    const dataDir = join(mkdtempSync(join(tmpdir(), "wdip-start-")), "data");
    const lines: string[] = [];
    const result = await startServer(await envFor(dataDir), {
      write: (l) => lines.push(l),
    });
    if (!result.ok) {
      throw new Error("should have started");
    }
    await result.value.close();
    const events = lines.map((l) => JSON.parse(l).event);
    expect(events).toContain("server-started");
    expect(events).toContain("server-stopped");
    expect(sharedConfig.sync.apiVersion).toBeGreaterThan(0);
  });
});
