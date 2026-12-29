import { mkdtempSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAppServer } from "../../src/server/app";
import { createDevice } from "../../src/server/auth";
import { type ServerConfig, serverDefaults } from "../../src/server/config";
import { openDatabase } from "../../src/server/db";
import { sha256Hex } from "../../src/server/hash";
import { createLogger } from "../../src/server/logger";
import { createPhotoFiles } from "../../src/server/photoFiles";
import { sharedConfig } from "../../src/shared/config";

export const ORIGIN = "https://phone.example.ts.net:9443";
const { headers: h, photoMime } = sharedConfig.sync;

export type TestServer = Awaited<ReturnType<typeof startTestServer>>;

/** A real server on a free port, with a temporary database and photo folder. */
export async function startTestServer(
  overrides: Partial<ServerConfig> = {},
  options: { dbFile?: boolean; busyTimeoutMs?: number } = {},
) {
  const dataDir = mkdtempSync(join(tmpdir(), "wdip-http-"));
  const photoDir = join(dataDir, "photos");
  const config: ServerConfig = {
    host: serverDefaults.host,
    port: 0,
    dataDir,
    allowedOrigin: ORIGIN,
    maxJsonBytes: serverDefaults.maxJsonBytes,
    drainLimitBytes: serverDefaults.drainLimitBytes,
    lingerMs: serverDefaults.lingerMs,
    requestTimeoutMs: serverDefaults.requestTimeoutMs,
    headersTimeoutMs: serverDefaults.headersTimeoutMs,
    timeoutCheckIntervalMs: serverDefaults.timeoutCheckIntervalMs,
    pairing: { ...serverDefaults.pairing },
    ...overrides,
  };
  const dbPath = options.dbFile ? join(dataDir, "where.sqlite") : ":memory:";
  const db = openDatabase(
    dbPath,
    options.busyTimeoutMs === undefined
      ? {}
      : { busyTimeoutMs: options.busyTimeoutMs },
  );
  const photos = createPhotoFiles(photoDir);
  const logs: string[] = [];
  let clock = 1_000;
  let requests = 0;
  let seed = 0;
  const tick = () => {
    clock += 1;
    return clock;
  };
  const nextRequestId = () => {
    requests += 1;
    return `req-${requests}`;
  };
  const nextSeed = () => {
    seed += 1;
    return seed;
  };
  const log = createLogger(
    (line) => logs.push(line),
    () => clock,
  );
  const device = createDevice(db, "test phone", {
    randomBytes: (n) => new Uint8Array(n).fill(nextSeed()),
    now: () => clock,
  });
  const server = createAppServer({
    config,
    db,
    photos,
    log,
    now: tick,
    newRequestId: nextRequestId,
    randomBytes: (n) => new Uint8Array(n).fill(nextSeed()),
  });
  await new Promise<void>((resolve) =>
    server.listen(0, config.host, () => resolve()),
  );
  const port = (server.address() as AddressInfo).port;
  const url = `http://${config.host}:${port}`;
  return {
    url,
    port,
    host: config.host,
    token: device.token,
    deviceId: device.id,
    db,
    photos,
    photoDir,
    dbPath,
    config,
    now: tick,
    advance: (ms: number) => {
      clock += ms;
    },
    server,
    logs,
    /** Every log line, parsed. */
    lines: () => logs.map((l) => JSON.parse(l) as Record<string, unknown>),
    auth: { authorization: `Bearer ${device.token}` },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        db.close();
      } catch {
        // Already closed by the test.
      }
    },
  };
}

export const jpeg = (size: number, fill = 7): Uint8Array => {
  const bytes = new Uint8Array(size).fill(fill);
  bytes.set([0xff, 0xd8, 0xff], 0);
  return bytes;
};

/** The headers a phone sends with a photo. */
export function photoHeaders(
  bytes: Uint8Array,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    [h.contentType]: photoMime,
    [h.sha256]: sha256Hex(bytes),
    [h.width]: "640",
    [h.height]: "480",
    [h.createdAt]: "1000",
    ...extra,
  };
}

export const json = (value: unknown): string => JSON.stringify(value);

export const placeBody = (extra: Record<string, unknown> = {}) => ({
  id: "p-1",
  name: "서랍",
  createdAt: 100,
  updatedAt: 100,
  ...extra,
});

export const recordBody = (extra: Record<string, unknown> = {}) => ({
  id: "r-1",
  name: "여권",
  placeId: "p-1",
  createdAt: 200,
  updatedAt: 200,
  ...extra,
});
