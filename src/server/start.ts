import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Result } from "../shared/domain/records";
import { createAppServer } from "./app";
import { type ConfigError, loadServerConfig } from "./config";
import { openDatabase } from "./db";
import { createLogger } from "./logger";
import { createPhotoFiles } from "./photoFiles";

export const DB_FILE_NAME = "where.sqlite";
export const PHOTO_FOLDER_NAME = "photos";
/** Only this user may open the data folder: it holds every photo and name. */
const DATA_FOLDER_MODE = 0o700;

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

  mkdirSync(config.dataDir, { recursive: true, mode: DATA_FOLDER_MODE });
  const db = openDatabase(join(config.dataDir, DB_FILE_NAME));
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
