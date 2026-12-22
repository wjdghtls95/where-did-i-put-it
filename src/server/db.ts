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

/** Raise this when the tables change; a database from a higher number is refused, not guessed at. */
export const DB_VERSION = 1;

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

function readVersion(raw: DatabaseSync): number {
  const row = raw.prepare("pragma user_version").get();
  return Number(row?.user_version ?? 0);
}

function prepare(raw: DatabaseSync): void {
  // Order matters: reading the version is the first thing that touches the file, so a file that
  // is not a database fails here.
  const version = readVersion(raw);
  if (version > DB_VERSION) {
    throw new DbError("DB_TOO_NEW");
  }
  raw.exec("pragma foreign_keys = on");
  if (version < DB_VERSION) {
    raw.exec("begin");
    try {
      raw.exec(SCHEMA_V1);
      raw.exec(`pragma user_version = ${DB_VERSION}`);
      raw.exec("commit");
    } catch (error) {
      raw.exec("rollback");
      throw error;
    }
  }
}

export function openDatabase(path: string): Db {
  const raw = new DatabaseSync(path);
  try {
    prepare(raw);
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
