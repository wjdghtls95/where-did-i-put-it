import type { ContractError } from "../shared/contract/api";
import type { Result } from "../shared/domain/records";
import type { Db } from "./db";
import type { ErrorCode } from "./errors";
import { sha256Hex } from "./hash";

/** A token is this many random bytes, written as twice as many hex characters. */
export const TOKEN_BYTES = 32;
const DEVICE_ID_BYTES = 8;
const DEVICE_ID_PREFIX = "d-";

/** Things the server cannot decide alone, so the caller (and a test) provides them. */
export type AuthDeps = {
  randomBytes: (n: number) => Uint8Array;
  now: () => number;
};

const HEX_RADIX = 16;
const HEX_CHARS_PER_BYTE = 2;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) =>
    b.toString(HEX_RADIX).padStart(HEX_CHARS_PER_BYTE, "0"),
  ).join("");

const HEX_CHAR = "[0-9a-f]";
const TOKEN_FORMAT = new RegExp(
  `^${HEX_CHAR}{${TOKEN_BYTES * HEX_CHARS_PER_BYTE}}$`,
);
const HEADER_FORMAT = /^bearer ([^\s,]+)$/i;

export const hashToken = (token: string): string => sha256Hex(token);

/** Makes a device and returns its token. The token is shown once; only its hash is kept. */
export function createDevice(
  db: Db,
  name: string,
  deps: AuthDeps,
): { id: string; token: string } {
  const id = `${DEVICE_ID_PREFIX}${toHex(deps.randomBytes(DEVICE_ID_BYTES))}`;
  const token = toHex(deps.randomBytes(TOKEN_BYTES));
  db.run(
    "insert into devices (id, name, token_hash, created_at) values (?, ?, ?, ?)",
    [id, name, hashToken(token), deps.now()],
  );
  return { id, token };
}

/**
 * Checks `Authorization: Bearer <token>`. A header of the wrong shape, or a token of the wrong
 * length, is refused before anything is looked up, so a huge header costs nothing.
 */
export function authenticate(
  db: Db,
  header: string | undefined,
): Result<{ deviceId: string }, ContractError> {
  const token =
    header === undefined ? undefined : HEADER_FORMAT.exec(header)?.[1];
  if (token === undefined || !TOKEN_FORMAT.test(token)) {
    return { ok: false, error: "UNAUTHORIZED" };
  }
  const row = db.get(
    "select id from devices where token_hash = ? and revoked_at is null",
    [hashToken(token)],
  );
  return row === undefined
    ? { ok: false, error: "UNAUTHORIZED" }
    : { ok: true, value: { deviceId: String(row.id) } };
}

/** Stops a device from being accepted. Revoking again keeps the first time. */
export function revokeDevice(
  db: Db,
  deviceId: string,
  deps: Pick<AuthDeps, "now">,
): Result<true, ErrorCode> {
  if (
    db.get("select 1 as found from devices where id = ?", [deviceId]) ===
    undefined
  ) {
    return { ok: false, error: "NOT_FOUND" };
  }
  db.run(
    "update devices set revoked_at = ? where id = ? and revoked_at is null",
    [deps.now(), deviceId],
  );
  return { ok: true, value: true };
}
