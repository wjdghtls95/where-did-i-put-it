import type { ContractError } from "../shared/contract/api";
import type { Result } from "../shared/domain/records";
import { createDevice } from "./auth";
import type { Db } from "./db";
import { sha256Hex } from "./hash";

const HEX_RADIX = 16;
const HEX_CHARS_PER_BYTE = 2;
/** Codes this much older than their expiry are cleared away when a new code is made. */
const KEEP_AFTER_EXPIRY_FACTOR = 100;

export type PairingDeps = {
  randomBytes: (n: number) => Uint8Array;
  now: () => number;
};

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) =>
    b.toString(HEX_RADIX).padStart(HEX_CHARS_PER_BYTE, "0"),
  ).join("");

/** The number of random bytes in a code: 16 bytes make 32 hex characters. */
export const CODE_BYTES = 16;

/**
 * Makes a one-time code that works for `ttlMs`. The code is returned once; the database keeps
 * only its hash, so a copy of the database file does not reveal any code.
 */
export function createPairingCode(
  db: Db,
  deps: PairingDeps & { ttlMs: number },
): { code: string; expiresAt: number } {
  const now = deps.now();
  const code = toHex(deps.randomBytes(CODE_BYTES));
  const expiresAt = now + deps.ttlMs;
  db.transaction(() => {
    db.run("delete from pairing_codes where expires_at < ?", [
      now - deps.ttlMs * KEEP_AFTER_EXPIRY_FACTOR,
    ]);
    db.run(
      "insert into pairing_codes (code_hash, created_at, expires_at) values (?, ?, ?)",
      [sha256Hex(code), now, expiresAt],
    );
  });
  return { code, expiresAt };
}

/**
 * Trades a code for a device and its token. All or nothing: the code is marked used and the device
 * is made in one step, so a failure leaves the code usable and a second use never succeeds.
 */
export function redeemPairingCode(
  db: Db,
  code: string,
  deviceName: string,
  deps: PairingDeps,
): Result<{ token: string; deviceId: string }, ContractError> {
  return db.transaction(() => {
    const now = deps.now();
    const row = db.get(
      "select id from pairing_codes where code_hash = ? and used_at is null and expires_at > ?",
      [sha256Hex(code), now],
    );
    if (row === undefined) {
      return { ok: false, error: "INVALID_CODE" } as const;
    }
    db.run("update pairing_codes set used_at = ? where id = ?", [
      now,
      row.id ?? null,
    ]);
    const device = createDevice(db, deviceName, deps);
    return {
      ok: true,
      value: { token: device.token, deviceId: device.id },
    } as const;
  });
}

/** Counts recent failures so guessing codes gets slower. Remembers only the last `limit`. */
export function createFailureThrottle(options: {
  limit: number;
  windowMs: number;
  now: () => number;
}): { blocked: () => boolean; fail: () => void; size: () => number } {
  const failures: number[] = [];
  const prune = () => {
    const cutoff = options.now() - options.windowMs;
    while (failures.length > 0 && (failures[0] ?? 0) <= cutoff) {
      failures.shift();
    }
  };
  return {
    blocked() {
      prune();
      return failures.length >= options.limit;
    },
    fail() {
      prune();
      failures.push(options.now());
      while (failures.length > options.limit) {
        failures.shift();
      }
    },
    size: () => failures.length,
  };
}
