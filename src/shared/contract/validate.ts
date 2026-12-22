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
