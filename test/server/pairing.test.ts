import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import { authenticate, hashToken } from "../../src/server/auth";
import { DB_VERSION, openDatabase } from "../../src/server/db";
import {
  createFailureThrottle,
  createPairingCode,
  redeemPairingCode,
} from "../../src/server/pairing";
import { sharedConfig } from "../../src/shared/config";

const TTL = 600_000;
let seed = 0;
const nextSeed = () => {
  seed = (seed % 250) + 1;
  return seed;
};
const deps = (now: () => number) => ({
  randomBytes: (n: number) => new Uint8Array(n).fill(nextSeed()),
  now,
  ttlMs: TTL,
});

describe("database version 2", () => {
  test("a new database has the pairing table and version 2", () => {
    const db = openDatabase(":memory:");
    expect(DB_VERSION).toBe(2);
    expect(db.get("pragma user_version", [])?.user_version).toBe(2);
    expect(
      db.get("select name from sqlite_master where name = 'pairing_codes'", []),
    ).toBeDefined();
  });

  test("a version 1 database is upgraded when opened and keeps what it had", () => {
    const path = join(mkdtempSync(join(tmpdir(), "wdip-mig-")), "v1.sqlite");
    // Build a version 1 database by hand, with a device and a photo in it.
    const raw = new DatabaseSync(path);
    raw.exec(`
      create table photos (id text primary key, mime text not null, width integer not null,
        height integer not null, bytes integer not null, sha256 text not null, created_at integer not null);
      create table places (id text primary key, name text not null, photo_id text references photos(id),
        created_at integer not null, updated_at integer not null, deleted_at integer);
      create table records (id text primary key, name text not null, place_id text not null references places(id),
        item_photo_id text references photos(id), created_at integer not null, updated_at integer not null, deleted_at integer);
      create table changes (seq integer primary key autoincrement, kind text not null, id text not null,
        updated_at integer not null, deleted integer not null default 0);
      create table devices (id text primary key, name text not null, token_hash text not null unique,
        created_at integer not null, revoked_at integer);
      insert into devices values ('d-1', 'old phone', 'hash', 1, null);
      insert into photos values ('ph', 'image/jpeg', 1, 1, 1, 'a', 1);
      pragma user_version = 1;
    `);
    raw.close();
    const db = openDatabase(path);
    expect(db.get("pragma user_version", [])?.user_version).toBe(2);
    expect(db.get("select name from devices where id = 'd-1'", [])?.name).toBe(
      "old phone",
    );
    expect(db.get("select count(*) as n from photos", [])?.n).toBe(1);
    expect(db.all("select * from pairing_codes", [])).toEqual([]);
    db.close();
    // Opening the upgraded file again changes nothing.
    const again = openDatabase(path);
    expect(again.get("pragma user_version", [])?.user_version).toBe(2);
    again.close();
  });
});

describe("createPairingCode", () => {
  test("gives a code of 32 lowercase hex digits and says when it stops working", () => {
    const db = openDatabase(":memory:");
    const made = createPairingCode(
      db,
      deps(() => 1000),
    );
    expect(made.code).toMatch(sharedConfig.sync.pairing.codePattern);
    expect(made.expiresAt).toBe(1000 + TTL);
  });

  test("keeps only a hash of the code, never the code", () => {
    const db = openDatabase(":memory:");
    const { code } = createPairingCode(
      db,
      deps(() => 1),
    );
    expect(
      JSON.stringify(db.all("select * from pairing_codes", [])),
    ).not.toContain(code);
    expect(db.get("select code_hash from pairing_codes", [])?.code_hash).toBe(
      hashToken(code),
    );
  });

  test("two codes are different", () => {
    const db = openDatabase(":memory:");
    const a = createPairingCode(
      db,
      deps(() => 1),
    );
    const b = createPairingCode(
      db,
      deps(() => 1),
    );
    expect(a.code).not.toBe(b.code);
  });

  test("old used or expired codes are cleared away when a new one is made", () => {
    const db = openDatabase(":memory:");
    createPairingCode(
      db,
      deps(() => 1),
    );
    const much = TTL * 200;
    createPairingCode(
      db,
      deps(() => much),
    );
    expect(db.get("select count(*) as n from pairing_codes", [])?.n).toBe(1);
  });
});

describe("redeemPairingCode", () => {
  const setup = (now = 1000) => {
    const db = openDatabase(":memory:");
    const { code } = createPairingCode(
      db,
      deps(() => now),
    );
    return { db, code };
  };

  test("a good code gives a device and a token that is accepted afterwards", () => {
    const { db, code } = setup();
    const result = redeemPairingCode(
      db,
      code,
      "내 폰",
      deps(() => 2000),
    );
    if (!result.ok) {
      throw new Error("should work");
    }
    expect(authenticate(db, `Bearer ${result.value.token}`)).toEqual({
      ok: true,
      value: { deviceId: result.value.deviceId },
    });
    expect(db.get("select name from devices", [])?.name).toBe("내 폰");
  });

  test("a code works only once", () => {
    const { db, code } = setup();
    expect(
      redeemPairingCode(
        db,
        code,
        "a",
        deps(() => 2000),
      ).ok,
    ).toBe(true);
    expect(
      redeemPairingCode(
        db,
        code,
        "b",
        deps(() => 2001),
      ),
    ).toEqual({
      ok: false,
      error: "INVALID_CODE",
    });
    expect(db.get("select count(*) as n from devices", [])?.n).toBe(1);
  });

  test("a code works until the moment it expires, not after", () => {
    const first = setup(1000);
    expect(
      redeemPairingCode(
        first.db,
        first.code,
        "a",
        deps(() => 1000 + TTL - 1),
      ).ok,
    ).toBe(true);
    const second = setup(1000);
    expect(
      redeemPairingCode(
        second.db,
        second.code,
        "a",
        deps(() => 1000 + TTL),
      ),
    ).toEqual({ ok: false, error: "INVALID_CODE" });
  });

  test("a code that does not exist is refused and nothing is created", () => {
    const { db } = setup();
    expect(
      redeemPairingCode(
        db,
        "0".repeat(32),
        "a",
        deps(() => 2000),
      ),
    ).toEqual({ ok: false, error: "INVALID_CODE" });
    expect(db.get("select count(*) as n from devices", [])?.n).toBe(0);
  });

  test("an expired or used code leaves the table's other codes alone", () => {
    const db = openDatabase(":memory:");
    const a = createPairingCode(
      db,
      deps(() => 1000),
    );
    const b = createPairingCode(
      db,
      deps(() => 1000),
    );
    redeemPairingCode(
      db,
      a.code,
      "a",
      deps(() => 2000),
    );
    expect(
      redeemPairingCode(
        db,
        b.code,
        "b",
        deps(() => 2000),
      ).ok,
    ).toBe(true);
  });

  test("if making the device fails, the code is not used up", () => {
    const { db, code } = setup();
    const broken = {
      ...db,
      run: (sql: string, params: (string | number | null)[]) => {
        if (sql.includes("insert into devices")) {
          throw new Error("disk problem");
        }
        return db.run(sql, params);
      },
    };
    expect(() =>
      redeemPairingCode(
        broken,
        code,
        "a",
        deps(() => 2000),
      ),
    ).toThrow("disk problem");
    expect(
      redeemPairingCode(
        db,
        code,
        "a",
        deps(() => 2001),
      ).ok,
    ).toBe(true);
  });
});

describe("createFailureThrottle", () => {
  test("lets failures happen up to the limit, then says stop", () => {
    let now = 0;
    const throttle = createFailureThrottle({
      limit: 3,
      windowMs: 1000,
      now: () => now,
    });
    expect(throttle.blocked()).toBe(false);
    throttle.fail();
    throttle.fail();
    expect(throttle.blocked()).toBe(false);
    throttle.fail();
    expect(throttle.blocked()).toBe(true);
    now = 999;
    expect(throttle.blocked()).toBe(true);
  });

  test("the oldest failure stops counting once the window has passed", () => {
    let now = 0;
    const throttle = createFailureThrottle({
      limit: 2,
      windowMs: 1000,
      now: () => now,
    });
    throttle.fail();
    now = 500;
    throttle.fail();
    expect(throttle.blocked()).toBe(true);
    now = 1000;
    expect(throttle.blocked()).toBe(false);
  });

  test("a burst of failures at one instant does not make it remember them all", () => {
    const throttle = createFailureThrottle({
      limit: 5,
      windowMs: 1000,
      now: () => 7,
    });
    for (let i = 0; i < 10_000; i += 1) {
      throttle.fail();
    }
    expect(throttle.size()).toBe(5);
    expect(throttle.blocked()).toBe(true);
  });

  test("it does not keep growing: old failures are forgotten", () => {
    let now = 0;
    const throttle = createFailureThrottle({
      limit: 5,
      windowMs: 10,
      now: () => now,
    });
    for (let i = 0; i < 1000; i += 1) {
      now = i * 20;
      throttle.fail();
    }
    expect(throttle.blocked()).toBe(false);
    expect(throttle.size()).toBeLessThanOrEqual(5);
  });
});
