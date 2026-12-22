/**
 * The only file that uses `node:sqlite`. It is an experimental Node feature, so if a Node update
 * changes it, this is the one place to fix. Everything else talks to the small `Db` shape below.
 */
import { DatabaseSync } from "node:sqlite";

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

export type Db = {
  run: (sql: string, params: SqlValue[]) => void;
  get: (sql: string, params: SqlValue[]) => Row | undefined;
  all: (sql: string, params: SqlValue[]) => Row[];
  /** Runs `fn` as one unit: all of it is kept, or (if it throws) none of it. Joins an open one. */
  transaction: <T>(fn: () => T) => T;
  close: () => void;
};

export type DbErrorCode = "DB_TOO_NEW" | "DB_UNREADABLE";

export class DbError extends Error {
  constructor(
    readonly code: DbErrorCode,
    options?: { cause?: unknown },
  ) {
    super(code, options);
    this.name = "DbError";
  }
}

const SCHEMA_V1 = `
create table photos (
  id text primary key,
  mime text not null,
  width integer not null,
  height integer not null,
  bytes integer not null,
  sha256 text not null,
  created_at integer not null
);
create table places (
  id text primary key,
  name text not null,
  photo_id text references photos(id),
  created_at integer not null,
  updated_at integer not null,
  deleted_at integer
);
create table records (
  id text primary key,
  name text not null,
  place_id text not null references places(id),
  item_photo_id text references photos(id),
  created_at integer not null,
  updated_at integer not null,
  deleted_at integer
);
create table changes (
  seq integer primary key autoincrement,
  kind text not null,
  id text not null,
  updated_at integer not null,
  deleted integer not null default 0
);
create table devices (
  id text primary key,
  name text not null,
  token_hash text not null unique,
  created_at integer not null,
  revoked_at integer
);
`;

/** Version 2: one-time codes that pair a new phone. Only a hash of each code is kept. */
const SCHEMA_V2 = `
create table pairing_codes (
  id integer primary key autoincrement,
  code_hash text not null unique,
  created_at integer not null,
  expires_at integer not null,
  used_at integer
);
`;

/**
 * One step per version: step N takes a database from version N to N + 1. Add a step at the end
 * when the tables change. A database from a higher version is refused, not guessed at.
 */
export const MIGRATIONS: readonly string[] = [SCHEMA_V1, SCHEMA_V2];
export const DB_VERSION = MIGRATIONS.length;

function readVersion(raw: DatabaseSync): number {
  const row = raw.prepare("pragma user_version").get();
  return Number(row?.user_version ?? 0);
}

function prepare(raw: DatabaseSync): void {
  // Order matters: reading the version is the first thing that touches the file, so a file that
  // is not a database fails here.
  const seen = readVersion(raw);
  if (seen > DB_VERSION) {
    throw new DbError("DB_TOO_NEW");
  }
  raw.exec("pragma foreign_keys = on");
  if (seen < DB_VERSION) {
    raw.exec("begin immediate");
    try {
      // Another program (the server and a command line both open this file) may have finished
      // the upgrade while this one waited for the lock, so the version is read again here.
      const version = readVersion(raw);
      if (version > DB_VERSION) {
        throw new DbError("DB_TOO_NEW");
      }
      for (const step of MIGRATIONS.slice(version)) {
        raw.exec(step);
      }
      raw.exec(`pragma user_version = ${DB_VERSION}`);
      raw.exec("commit");
    } catch (error) {
      raw.exec("rollback");
      throw error;
    }
  }
}

/** How long a statement waits for another program that holds the file, before it gives up. */
export const DEFAULT_BUSY_TIMEOUT_MS = 1000;
const IN_MEMORY = ":memory:";

/**
 * Lets readers and a writer work at once, which the server and a command line do. If the switch
 * is refused (another program holds the file, or the disk does not support it) the database just
 * stays in its current mode: slower to share, but nothing is lost, so this is not an error.
 */
function enableWriteAheadLog(raw: DatabaseSync): void {
  try {
    raw.exec("pragma journal_mode = wal");
  } catch {
    // Stay in the current mode.
  }
}

export function openDatabase(
  path: string,
  options: { busyTimeoutMs?: number } = {},
): Db {
  const raw = new DatabaseSync(path);
  try {
    raw.exec(
      `pragma busy_timeout = ${options.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS}`,
    );
    prepare(raw);
    if (path !== IN_MEMORY) {
      enableWriteAheadLog(raw);
    }
  } catch (error) {
    raw.close();
    throw error instanceof DbError
      ? error
      : new DbError("DB_UNREADABLE", { cause: error });
  }

  let depth = 0;
  const run: Db["run"] = (sql, params) => {
    raw.prepare(sql).run(...params);
  };
  return {
    run,
    get: (sql, params) => raw.prepare(sql).get(...params) as Row | undefined,
    all: (sql, params) => raw.prepare(sql).all(...params) as Row[],
    transaction: <T>(fn: () => T): T => {
      if (depth > 0) {
        return fn();
      }
      raw.exec("begin immediate");
      depth += 1;
      try {
        const result = fn();
        raw.exec("commit");
        return result;
      } catch (error) {
        raw.exec("rollback");
        throw error;
      } finally {
        depth -= 1;
      }
    },
    close: () => raw.close(),
  };
}
