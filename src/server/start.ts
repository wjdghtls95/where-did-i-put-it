import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Result } from "../shared/domain/records";
import { createAppServer } from "./app";
import { type ConfigError, loadServerConfig } from "./config";
import { type Db, openDatabase } from "./db";
import { createLogger } from "./logger";
import { createPhotoFiles } from "./photoFiles";

export const DB_FILE_NAME = "where.sqlite";
export const PHOTO_FOLDER_NAME = "photos";
/** Only this user may open the data folder: it holds every photo and name. */
const DATA_FOLDER_MODE = 0o700;

/** Makes the data folder private if it is new, and opens the database in it. */
export function openDataDatabase(dataDir: string): Db {
  mkdirSync(dataDir, { recursive: true, mode: DATA_FOLDER_MODE });
  return openDatabase(join(dataDir, DB_FILE_NAME));
}

/**
 * Opens the database of a data folder that has been used, and says so if it has not. Nothing is
 * created, so a mistyped folder is reported instead of silently getting an empty database.
 */
export function openExistingDatabase(
  dataDir: string,
  options: { busyTimeoutMs?: number } = {},
): Db | undefined {
  const file = join(dataDir, DB_FILE_NAME);
  return existsSync(file) ? openDatabase(file, options) : undefined;
}

export type Running = {
  port: number;
  close: () => Promise<void>;
};

type Env = Record<string, string | undefined>;

/**
 * Reads the settings, opens the database and starts listening. A bad setting is returned as a
 * list of problems before anything is created; a problem with the machine (a data folder that is
 * a file, a database that is too new) is thrown with its code, for `main.ts` to print.
 */
export async function startServer(
  env: Env,
  out: { write: (line: string) => void },
): Promise<Result<Running, ConfigError[]>> {
  const loaded = loadServerConfig(env);
  if (!loaded.ok) {
    return loaded;
  }
  const config = loaded.value;
  const log = createLogger(out.write, Date.now);

  const db = openDataDatabase(config.dataDir);
  const server = createAppServer({
    config,
    db,
    photos: createPhotoFiles(join(config.dataDir, PHOTO_FOLDER_NAME)),
    log,
    now: Date.now,
    newRequestId: randomUUID,
    randomBytes: (n) => new Uint8Array(randomBytes(n)),
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.port, config.host, () => resolve());
    });
  } catch (error) {
    db.close();
    throw error;
  }

  const address = server.address();
  const port =
    typeof address === "object" && address !== null
      ? address.port
      : config.port;
  log.info("server-started", { code: `${config.host}:${port}` });
  return {
    ok: true,
    value: {
      port,
      close: async () => {
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
        db.close();
        log.info("server-stopped");
      },
    },
  };
}
