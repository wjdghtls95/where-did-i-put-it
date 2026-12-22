import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import {
  DB_VERSION,
  DbError,
  MIGRATIONS,
  openDatabase,
} from "../../src/server/db";

describe("two programs opening an old database at the same time", () => {
  test("the one that waits does not run the upgrade again", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "wdip-race-")), "old.sqlite");
    // A database as version 1 left it.
    const old = new DatabaseSync(path);
    old.exec(MIGRATIONS[0] ?? "");
    old.exec("pragma user_version = 1");
    old.close();
    expect(DB_VERSION).toBeGreaterThan(1);

    // Another program starts the upgrade first and holds it open for a moment.
    const rest = MIGRATIONS.slice(1).join("\n");
    const other = spawn(
      process.execPath,
      [
        "-e",
        `const { DatabaseSync } = require("node:sqlite");
         const db = new DatabaseSync(process.argv[1]);
         db.exec("begin immediate");
         db.exec(process.argv[2]);
         db.exec("pragma user_version = ${DB_VERSION}");
         console.log("upgrading");
         setTimeout(() => { db.exec("commit"); db.close(); }, 300);`,
        path,
        rest,
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    await new Promise<void>((resolve) => {
      other.stdout.once("data", () => resolve());
    });

    // This one sees version 1, waits for the other to finish, and must then find nothing to do.
    const db = openDatabase(path, { busyTimeoutMs: 3000 });
    expect(db.get("pragma user_version", [])?.user_version).toBe(DB_VERSION);
    expect(
      db.get("select name from sqlite_master where name = 'pairing_codes'", []),
    ).toBeDefined();
    db.close();
    other.kill();
  });

  test("if the other program upgraded to a newer version than this one knows, this one refuses and does not lower the version", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "wdip-race-")), "old.sqlite");
    const old = new DatabaseSync(path);
    old.exec(MIGRATIONS[0] ?? "");
    old.exec("pragma user_version = 1");
    old.close();

    const newer = DB_VERSION + 1;
    const other = spawn(
      process.execPath,
      [
        "-e",
        `const { DatabaseSync } = require("node:sqlite");
         const db = new DatabaseSync(process.argv[1]);
         db.exec("begin immediate");
         db.exec("pragma user_version = ${newer}");
         console.log("upgrading");
         setTimeout(() => { db.exec("commit"); db.close(); }, 300);`,
        path,
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    await new Promise<void>((resolve) => {
      other.stdout.once("data", () => resolve());
    });

    expect(() => openDatabase(path, { busyTimeoutMs: 3000 })).toThrowError(
      DbError,
    );
    const check = new DatabaseSync(path);
    const row = check.prepare("pragma user_version").get();
    check.close();
    expect(Number(row?.user_version)).toBe(newer);
    other.kill();
  });
});
