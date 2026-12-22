import { describe, expect, test } from "vitest";
import {
  authenticate,
  createDevice,
  hashToken,
  revokeDevice,
  TOKEN_BYTES,
} from "../../src/server/auth";
import { type Db, openDatabase } from "../../src/server/db";

let counter = 0;
const deps = {
  randomBytes: (n: number) => {
    counter += 1;
    return new Uint8Array(n).fill(counter);
  },
  now: () => 1000,
};

const setup = () => {
  const db = openDatabase(":memory:");
  const device = createDevice(db, "phone", deps);
  return { db, device };
};

const bearer = (token: string) => `Bearer ${token}`;

describe("hashToken", () => {
  test("is the sha256 of the text as lowercase hex", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("createDevice", () => {
  test("gives a token that is long hex, different for every device", () => {
    const db = openDatabase(":memory:");
    const a = createDevice(db, "phone", deps);
    const b = createDevice(db, "phone", deps);
    expect(a.token).toMatch(new RegExp(`^[0-9a-f]{${TOKEN_BYTES * 2}}$`));
    expect(a.token).not.toBe(b.token);
    expect(a.id).not.toBe(b.id);
  });

  test("keeps only a hash of the token, never the token", () => {
    const { db, device } = setup();
    const rows = db.all("select * from devices", []);
    expect(JSON.stringify(rows)).not.toContain(device.token);
    expect(rows[0]?.token_hash).toBe(hashToken(device.token));
  });
});

describe("authenticate", () => {
  test("accepts the token of a device", () => {
    const { db, device } = setup();
    expect(authenticate(db, bearer(device.token))).toEqual({
      ok: true,
      value: { deviceId: device.id },
    });
  });

  test("the word Bearer may be in any letter case", () => {
    const { db, device } = setup();
    expect(authenticate(db, `bearer ${device.token}`).ok).toBe(true);
  });

  test("refuses a missing or empty header", () => {
    const { db } = setup();
    for (const header of [undefined, "", " "]) {
      expect(authenticate(db, header)).toEqual({
        ok: false,
        error: "UNAUTHORIZED",
      });
    }
  });

  test("refuses a header that is not exactly: Bearer, one space, one token", () => {
    const { db, device } = setup();
    const t = device.token;
    for (const header of [
      "Bearer",
      "Bearer ",
      `Bearer  ${t}`,
      `Bearer ${t} extra`,
      `Bearer ${t},Bearer ${t}`,
      `Basic ${t}`,
      t,
      `Bearer ${t}\n`,
      `Bearer ${t.toUpperCase()}`,
    ]) {
      expect(authenticate(db, header), header).toEqual({
        ok: false,
        error: "UNAUTHORIZED",
      });
    }
  });

  test("refuses a wrong token", () => {
    const { db } = setup();
    expect(authenticate(db, bearer("0".repeat(TOKEN_BYTES * 2))).ok).toBe(
      false,
    );
  });

  test("refuses a very long token without looking anything up", () => {
    const { db } = setup();
    const calls: string[] = [];
    const spy: Db = {
      ...db,
      get: (sql, params) => {
        calls.push(sql);
        return db.get(sql, params);
      },
    };
    expect(authenticate(spy, bearer("a".repeat(100_000))).ok).toBe(false);
    expect(calls).toEqual([]);
  });

  test("refuses a device that was revoked, and keeps accepting the others", () => {
    const db = openDatabase(":memory:");
    const gone = createDevice(db, "old phone", deps);
    const kept = createDevice(db, "new phone", deps);
    revokeDevice(db, gone.id, deps);
    expect(authenticate(db, bearer(gone.token)).ok).toBe(false);
    expect(authenticate(db, bearer(kept.token)).ok).toBe(true);
  });

  test("revoking a device that does not exist says so instead of pretending", () => {
    const db = openDatabase(":memory:");
    expect(revokeDevice(db, "nope", deps)).toEqual({
      ok: false,
      error: "NOT_FOUND",
    });
  });

  test("revoking twice keeps the first time", () => {
    const { db, device } = setup();
    revokeDevice(db, device.id, { ...deps, now: () => 5 });
    revokeDevice(db, device.id, { ...deps, now: () => 9 });
    expect(db.get("select revoked_at from devices", [])?.revoked_at).toBe(5);
  });
});
