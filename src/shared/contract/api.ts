/**
 * The agreement between the phone and a server. Both sides import these names, so a change here
 * shows up as a type error on whichever side was not updated.
 *
 *   GET /ping              checks the token and the connection (small, before any big upload)
 *   PUT /photos/:id        the picture bytes; header `X-Sha256` is checked by the server
 *   PUT /places/:id        a place as JSON
 *   PUT /records/:id       a record as JSON
 *
 * The phone sends in this order: photos, places, records. Sending the same id again is safe.
 * Planned for later steps, shape only: GET /changes?since= (restore), GET /events (live view).
 */

/** Things a server can answer that mean "no", each tied to one HTTP status. */
export type ContractError =
  | "UNAUTHORIZED"
  | "INVALID_ID"
  | "ID_MISMATCH"
  | "INVALID_BODY"
  | "NAME_EMPTY"
  | "NAME_TOO_LONG"
  | "INVALID_TIME"
  | "INVALID_PHOTO"
  | "HASH_MISMATCH"
  | "TOO_BIG"
  | "MISSING_REFERENCE"
  | "PHOTO_CONFLICT"
  | "INVALID_CODE"
  | "RATE_LIMITED";

const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const CONFLICT = 409;
const TOO_BIG = 413;
const TOO_MANY = 429;

export const ERROR_STATUS: Record<ContractError, number> = {
  UNAUTHORIZED,
  INVALID_ID: BAD_REQUEST,
  ID_MISMATCH: BAD_REQUEST,
  INVALID_BODY: BAD_REQUEST,
  NAME_EMPTY: BAD_REQUEST,
  NAME_TOO_LONG: BAD_REQUEST,
  INVALID_TIME: BAD_REQUEST,
  INVALID_PHOTO: BAD_REQUEST,
  HASH_MISMATCH: BAD_REQUEST,
  TOO_BIG,
  MISSING_REFERENCE: CONFLICT,
  PHOTO_CONFLICT: CONFLICT,
  INVALID_CODE: UNAUTHORIZED,
  RATE_LIMITED: TOO_MANY,
};

export function statusOf(error: ContractError): number {
  return ERROR_STATUS[error];
}

/** What a server says about an item it was sent. */
export type UpsertOutcome = "apply" | "already-had" | "stale";

/** The facts about a stored photo that travel as headers or JSON next to the bytes. */
export type PhotoMeta = {
  id: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  createdAt: number;
};
