import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { DB_VERSION, DbError, openDatabase } from "../../src/server/db";

const tempFile = (name = "t.sqlite") =>
  join(mkdtempSync(join(tmpdir(), "wdip-db-")), name);

const tables = (db: ReturnType<typeof openDatabase>) =>
  db
    .all(
      "select name from sqlite_master where type = 'table' order by name",
      [],
    )
    .map((r) => r.name);

describe("openDatabase", () => {
  test("a new database gets every table and the current version", () => {
    const db = openDatabase(":memory:");
    expect(tables(db)).toEqual(
      expect.arrayContaining([
        "changes",
        "devices",
        "photos",
        "places",
        "records",
      ]),
    );
    expect(db.get("pragma user_version", [])?.user_version).toBe(DB_VERSION);
    db.close();
  });

  test("opening the same file again keeps the data and does not fail", () => {
    const path = tempFile();
    const first = openDatabase(path);
    first.run(
      "insert into photos (id, mime, width, height, bytes, sha256, created_at) values (?, ?, ?, ?, ?, ?, ?)",
      ["ph", "image/jpeg", 1, 1, 1, "a", 1],
    );
    first.close();
    const second = openDatabase(path);
    expect(second.get("select count(*) as n from photos", [])?.n).toBe(1);
    second.close();
  });

  test("a database made by a newer version is refused instead of being damaged", () => {
    const path = tempFile();
    const db = openDatabase(path);
    db.run(`pragma user_version = ${DB_VERSION + 1}`, []);
    db.close();
    expect(() => openDatabase(path)).toThrowError(DbError);
    try {
      openDatabase(path);
    } catch (e) {
      expect((e as DbError).code).toBe("DB_TOO_NEW");
    }
  });

  test("a file that is not a database is reported as unreadable", () => {
    const path = tempFile();
    writeFileSync(path, "this is not a database, just text ".repeat(50));
    try {
      openDatabase(path);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(DbError);
      expect((e as DbError).code).toBe("DB_UNREADABLE");
    }
  });

  test("a place that does not exist cannot be pointed at (foreign keys are on)", () => {
    const db = openDatabase(":memory:");
    expect(() =>
      db.run(
        "insert into records (id, name, place_id, created_at, updated_at) values (?, ?, ?, ?, ?)",
        ["r", "n", "nope", 1, 1],
      ),
    ).toThrow();
    db.close();
  });
});

describe("transaction", () => {
  test("keeps everything when the function finishes", () => {
    const db = openDatabase(":memory:");
    const result = db.transaction(() => {
      db.run(
        "insert into photos (id, mime, width, height, bytes, sha256, created_at) values ('a','m',1,1,1,'s',1)",
        [],
      );
      return "done";
    });
    expect(result).toBe("done");
    expect(db.get("select count(*) as n from photos", [])?.n).toBe(1);
  });

  test("undoes everything and rethrows when the function throws", () => {
    const db = openDatabase(":memory:");
    expect(() =>
      db.transaction(() => {
        db.run(
          "insert into photos (id, mime, width, height, bytes, sha256, created_at) values ('a','m',1,1,1,'s',1)",
          [],
        );
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(db.get("select count(*) as n from photos", [])?.n).toBe(0);
  });

  test("a transaction inside a transaction joins it, and the outer one can still undo all", () => {
    const db = openDatabase(":memory:");
    expect(() =>
      db.transaction(() => {
        db.transaction(() => {
          db.run(
            "insert into photos (id, mime, width, height, bytes, sha256, created_at) values ('a','m',1,1,1,'s',1)",
            [],
          );
        });
        throw new Error("outer fails");
      }),
    ).toThrow("outer fails");
    expect(db.get("select count(*) as n from photos", [])?.n).toBe(0);
  });

  test("after a failed transaction the database still works", () => {
    const db = openDatabase(":memory:");
    expect(() =>
      db.transaction(() => {
        throw new Error("x");
      }),
    ).toThrow();
    db.run(
      "insert into photos (id, mime, width, height, bytes, sha256, created_at) values ('a','m',1,1,1,'s',1)",
      [],
    );
    expect(db.get("select count(*) as n from photos", [])?.n).toBe(1);
  });
});
