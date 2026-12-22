import { type SyncRules, sharedConfig } from "../config";
import type { Place } from "../domain/places";
import { type ItemRecord, normalizeName, type Result } from "../domain/records";
import type { ContractError, PhotoMeta, UpsertOutcome } from "./api";

type Checked<T> = Result<T, ContractError>;
type Body = Record<string, unknown>;

const fail = (error: ContractError): { ok: false; error: ContractError } => ({
  ok: false,
  error,
});

const isBody = (input: unknown): input is Body =>
  typeof input === "object" && input !== null && !Array.isArray(input);

const isTime = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

const isCount = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** An id made by the phone. Only letters, digits and "-", so it can never name a path. */
export function validateId(
  id: unknown,
  rules: SyncRules = sharedConfig.sync,
): Checked<string> {
  if (
    typeof id !== "string" ||
    id.length === 0 ||
    id.length > rules.idMaxLength ||
    !rules.idPattern.test(id)
  ) {
    return fail("INVALID_ID");
  }
  return { ok: true, value: id };
}

/** An id that must be there and must be the one in the address. */
function ownId(body: Body, pathId: string, rules: SyncRules): Checked<string> {
  const id = validateId(body.id, rules);
  if (!id.ok) {
    return id;
  }
  return id.value === pathId ? id : fail("ID_MISMATCH");
}

/** An id that may be left out. */
function optionalId(
  value: unknown,
  rules: SyncRules,
): Checked<string | undefined> {
  return value === undefined
    ? { ok: true, value: undefined }
    : validateId(value, rules);
}

/** The fields records and places share. Anything not named here is dropped. */
function commonFields(
  body: Body,
  pathId: string,
  rules: SyncRules,
  nameRules = sharedConfig.limits,
): Checked<{
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}> {
  const id = ownId(body, pathId, rules);
  if (!id.ok) {
    return id;
  }
  if (typeof body.name !== "string") {
    return fail("INVALID_BODY");
  }
  const name = normalizeName(body.name, nameRules);
  if (!name.ok) {
    return fail(name.error === "EMPTY" ? "NAME_EMPTY" : "NAME_TOO_LONG");
  }
  const { createdAt, updatedAt, deletedAt } = body;
  if (typeof createdAt !== "number" || typeof updatedAt !== "number") {
    return fail("INVALID_BODY");
  }
  if (!isTime(createdAt) || !isTime(updatedAt) || updatedAt < createdAt) {
    return fail("INVALID_TIME");
  }
  if (deletedAt !== undefined && !isTime(deletedAt)) {
    return fail("INVALID_TIME");
  }
  const value = { id: id.value, name: name.value, createdAt, updatedAt };
  return {
    ok: true,
    value: deletedAt === undefined ? value : { ...value, deletedAt },
  };
}

/**
 * Checks a record sent to `PUT /records/:id` and returns it with only the fields the contract
 * knows. Fields it does not know are ignored, so a newer phone does not break an older server
 * (decision 014; tracked, because ignoring can hide data that was lost).
 */
export function validateRecordPayload(
  input: unknown,
  pathId: string,
  rules: SyncRules = sharedConfig.sync,
): Checked<ItemRecord> {
  if (!isBody(input)) {
    return fail("INVALID_BODY");
  }
  const common = commonFields(input, pathId, rules);
  if (!common.ok) {
    return common;
  }
  if (typeof input.placeId !== "string") {
    return fail("INVALID_BODY");
  }
  const placeId = validateId(input.placeId, rules);
  if (!placeId.ok) {
    return placeId;
  }
  const itemPhotoId = optionalId(input.itemPhotoId, rules);
  if (!itemPhotoId.ok) {
    return itemPhotoId;
  }
  const record: ItemRecord = { ...common.value, placeId: placeId.value };
  if (itemPhotoId.value !== undefined) {
    record.itemPhotoId = itemPhotoId.value;
  }
  return { ok: true, value: record };
}

/** Checks a place sent to `PUT /places/:id`. Same rules as a record. */
export function validatePlacePayload(
  input: unknown,
  pathId: string,
  rules: SyncRules = sharedConfig.sync,
): Checked<Place> {
  if (!isBody(input)) {
    return fail("INVALID_BODY");
  }
  const common = commonFields(input, pathId, rules);
  if (!common.ok) {
    return common;
  }
  const photoId = optionalId(input.photoId, rules);
  if (!photoId.ok) {
    return photoId;
  }
  const place: Place = { ...common.value };
  if (photoId.value !== undefined) {
    place.photoId = photoId.value;
  }
  return { ok: true, value: place };
}

/** Checks the facts about a photo that came with its bytes to `PUT /photos/:id`. */
export function validatePhotoMeta(
  input: unknown,
  pathId: string,
  rules: SyncRules = sharedConfig.sync,
  photoRules = sharedConfig.photo,
): Checked<PhotoMeta> {
  if (!isBody(input)) {
    return fail("INVALID_BODY");
  }
  const id = ownId(input, pathId, rules);
  if (!id.ok) {
    return id;
  }
  const { mime, width, height, bytes, sha256, createdAt } = input;
  if (typeof bytes === "number" && bytes > rules.maxPhotoBytes) {
    return fail("TOO_BIG");
  }
  const sizesFit =
    isCount(width) &&
    isCount(height) &&
    width <= photoRules.maxSide &&
    height <= photoRules.maxSide;
  if (
    mime !== rules.photoMime ||
    !isCount(bytes) ||
    !sizesFit ||
    typeof sha256 !== "string" ||
    !rules.sha256Pattern.test(sha256)
  ) {
    return fail("INVALID_PHOTO");
  }
  if (!isTime(createdAt)) {
    return fail("INVALID_TIME");
  }
  return {
    ok: true,
    value: { id: id.value, mime, width, height, bytes, sha256, createdAt },
  };
}

/**
 * What to do with something sent again or edited elsewhere: the newer `updatedAt` wins.
 * `stored` is the `updatedAt` the server already has, or nothing if it has never seen the item.
 */
export function resolveUpsert(
  incoming: number,
  stored: number | undefined,
): UpsertOutcome {
  if (stored === undefined || incoming > stored) {
    return "apply";
  }
  return incoming === stored ? "already-had" : "stale";
}

/** The first bytes every JPEG file starts with. */
const JPEG_START = [0xff, 0xd8, 0xff] as const;

/** Tells a real JPEG from text or another format that only claims to be one. */
export function looksLikeJpeg(bytes: Uint8Array): boolean {
  return JPEG_START.every((byte, i) => bytes[i] === byte);
}

/**
 * Names of the fields in `input` that the checker did not keep. Only names, never values, so they
 * are safe to write to a log. Used to see whether "ignore unknown fields" ever hides real data.
 */
export function ignoredFields(input: unknown, kept: object): string[] {
  if (!isBody(input)) {
    return [];
  }
  return Object.keys(input).filter((name) => !(name in kept));
}

const DIGITS_ONLY = /^[0-9]+$/;

/** A number written as plain digits, or NaN so the checker rejects it. */
function digits(text: string | undefined): number {
  return text !== undefined && DIGITS_ONLY.test(text)
    ? Number(text)
    : Number.NaN;
}

/**
 * Builds the facts about a photo from the request headers and the number of bytes that arrived.
 * Anything missing or not a number becomes NaN, which `validatePhotoMeta` rejects.
 */
export function photoMetaFromHeaders(
  id: string,
  headers: Record<string, string | undefined>,
  bytes: number,
  rules: SyncRules = sharedConfig.sync,
): PhotoMeta {
  const lower: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(headers)) {
    lower[name.toLowerCase()] = value;
  }
  const h = rules.headers;
  return {
    id,
    mime: lower[h.contentType] ?? "",
    width: digits(lower[h.width]),
    height: digits(lower[h.height]),
    bytes,
    sha256: lower[h.sha256] ?? "",
    createdAt: digits(lower[h.createdAt]),
  };
}

/** What a phone sends to `POST /pair`: the one-time code, and a name for itself. */
export type PairRequest = { code: string; name: string };

/**
 * Checks the body of `POST /pair`. A code of the wrong shape is refused as `INVALID_CODE` without
 * looking anything up, so nonsense never reaches the database.
 */
export function validatePairRequest(
  input: unknown,
  rules: SyncRules = sharedConfig.sync,
  nameRules = sharedConfig.limits,
): Checked<PairRequest> {
  if (!isBody(input) || typeof input.code !== "string") {
    return fail("INVALID_BODY");
  }
  if (!rules.pairing.codePattern.test(input.code)) {
    return fail("INVALID_CODE");
  }
  if (input.name === undefined) {
    return {
      ok: true,
      value: { code: input.code, name: rules.pairing.defaultName },
    };
  }
  if (typeof input.name !== "string") {
    return fail("INVALID_BODY");
  }
  // A device name is shown in a terminal: whitespace controls become spaces and the rest (such as
  // the escape character) are dropped, so a name cannot rewrite what the owner sees.
  const printable = input.name.replace(/\p{Cc}/gu, (c) =>
    /\s/.test(c) ? " " : "",
  );
  const name = normalizeName(printable, nameRules);
  if (!name.ok) {
    return fail(name.error === "EMPTY" ? "NAME_EMPTY" : "NAME_TOO_LONG");
  }
  return { ok: true, value: { code: input.code, name: name.value } };
}
