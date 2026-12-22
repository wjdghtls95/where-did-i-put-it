import { sharedConfig } from "../shared/config";
import {
  ignoredFields,
  looksLikeJpeg,
  photoMetaFromHeaders,
  validatePairRequest,
  validatePhotoMeta,
  validatePlacePayload,
  validateRecordPayload,
} from "../shared/contract/validate";
import type { ServerConfig } from "./config";
import type { Db } from "./db";
import type { ErrorCode } from "./errors";
import { sha256Hex } from "./hash";
import type { KeyedLock } from "./lock";
import { type Logger, STAGES, type Stage } from "./logger";
import { type createFailureThrottle, redeemPairingCode } from "./pairing";
import type { PhotoFiles } from "./photoFiles";
import type { Reply } from "./respond";
import {
  getPhoto,
  putPhoto,
  putPlace,
  putRecord,
  type StoreOutcome,
} from "./store";

const { sync } = sharedConfig;
const CREATED = 201;
const OK = 200;
const JSON_MIME = "application/json";
const TEXT_ENCODING = "utf-8";

/** What every handler needs. Built once in `app.ts`. */
export type Ctx = {
  config: ServerConfig;
  db: Db;
  photos: PhotoFiles;
  log: Logger;
  now: () => number;
  lock: KeyedLock;
  randomBytes: (n: number) => Uint8Array;
  pairThrottle: ReturnType<typeof createFailureThrottle>;
};

/** Which step a request is in, so an exception can be placed. The app reads it in its catch. */
export type Trace = { stage: Stage };

export type Failure = { fail: ErrorCode; stage: Stage };
export type Handled = Reply | Failure;

export const isFailure = (h: Handled | { value: unknown }): h is Failure =>
  "fail" in h;

const fail = (code: ErrorCode, stage: Stage): Failure => ({
  fail: code,
  stage,
});

const replyFor = (outcome: StoreOutcome): Reply => ({
  status: outcome === "created" ? CREATED : OK,
  body: { status: outcome },
});

type Headers = Record<string, string | undefined>;

export function ping(ctx: Ctx): Reply {
  return {
    status: OK,
    body: { ok: true, apiVersion: sync.apiVersion, serverTime: ctx.now() },
  };
}

/**
 * Keeps a photo. The file is written first and the database row second: a crash in between leaves
 * a file nobody points at (harmless, and sending the photo again completes it), never a row that
 * points at nothing.
 */
export async function putPhotoHandler(
  ctx: Ctx,
  trace: Trace,
  id: string,
  headers: Headers,
  bytes: Uint8Array,
): Promise<Handled> {
  trace.stage = STAGES.validate;
  const meta = validatePhotoMeta(
    photoMetaFromHeaders(id, headers, bytes.length),
    id,
  );
  if (!meta.ok) {
    return fail(meta.error, STAGES.validate);
  }
  if (sha256Hex(bytes) !== meta.value.sha256) {
    return fail("HASH_MISMATCH", STAGES.validate);
  }
  if (!looksLikeJpeg(bytes)) {
    return fail("INVALID_PHOTO", STAGES.validate);
  }

  return ctx.lock.run(id, async (): Promise<Handled> => {
    trace.stage = STAGES.store;
    const stored = getPhoto(ctx.db, id);
    if (stored !== undefined) {
      if (stored.sha256 !== meta.value.sha256) {
        return fail("PHOTO_CONFLICT", STAGES.store);
      }
      trace.stage = STAGES.photoFile;
      if (!(await ctx.photos.has(id))) {
        await ctx.photos.write(id, bytes);
      }
      return replyFor("already-had");
    }
    trace.stage = STAGES.photoFile;
    await ctx.photos.write(id, bytes);
    trace.stage = STAGES.store;
    const saved = putPhoto(ctx.db, meta.value);
    return saved.ok ? replyFor(saved.value) : fail(saved.error, STAGES.store);
  });
}

const isJson = (contentType: string | undefined): boolean =>
  contentType?.split(";")[0]?.trim().toLowerCase() === JSON_MIME;

/** Reads the body as JSON. A body that is not valid UTF-8 JSON is the phone's mistake: 400. */
function decodeJson(
  trace: Trace,
  headers: Headers,
  bytes: Uint8Array,
): { value: unknown } | Failure {
  trace.stage = STAGES.validate;
  if (!isJson(headers[sync.headers.contentType])) {
    return fail("UNSUPPORTED_TYPE", STAGES.validate);
  }
  try {
    const text = new TextDecoder(TEXT_ENCODING, { fatal: true }).decode(bytes);
    return { value: JSON.parse(text) as unknown };
  } catch {
    return fail("INVALID_BODY", STAGES.validate);
  }
}

/** The names of dropped fields go to the log (decision 014: watch what "ignore" hides). */
function logIgnored(
  ctx: Ctx,
  requestId: string,
  kind: string,
  id: string,
  sent: unknown,
  kept: object,
): void {
  const fields = ignoredFields(sent, kept);
  if (fields.length > 0) {
    ctx.log.info("ignored-fields", { requestId, kind, id, fields });
  }
}

export function putPlaceHandler(
  ctx: Ctx,
  trace: Trace,
  id: string,
  requestId: string,
  headers: Headers,
  bytes: Uint8Array,
): Handled {
  const body = decodeJson(trace, headers, bytes);
  if (isFailure(body)) {
    return body;
  }
  const place = validatePlacePayload(body.value, id);
  if (!place.ok) {
    return fail(place.error, STAGES.validate);
  }
  logIgnored(ctx, requestId, "place", id, body.value, place.value);
  trace.stage = STAGES.store;
  const saved = putPlace(ctx.db, place.value);
  return saved.ok ? replyFor(saved.value) : fail(saved.error, STAGES.store);
}

export function putRecordHandler(
  ctx: Ctx,
  trace: Trace,
  id: string,
  requestId: string,
  headers: Headers,
  bytes: Uint8Array,
): Handled {
  const body = decodeJson(trace, headers, bytes);
  if (isFailure(body)) {
    return body;
  }
  const record = validateRecordPayload(body.value, id);
  if (!record.ok) {
    return fail(record.error, STAGES.validate);
  }
  logIgnored(ctx, requestId, "record", id, body.value, record.value);
  trace.stage = STAGES.store;
  const saved = putRecord(ctx.db, record.value);
  return saved.ok ? replyFor(saved.value) : fail(saved.error, STAGES.store);
}

/**
 * Pairs a new phone: trades a one-time code for a token. A wrong code, whatever is wrong with it,
 * gets the same answer and counts as a failure, so guessing gets slower and learns nothing.
 * Neither the code nor the token is ever logged.
 */
export function pairHandler(
  ctx: Ctx,
  trace: Trace,
  requestId: string,
  headers: Headers,
  bytes: Uint8Array,
): Handled {
  const body = decodeJson(trace, headers, bytes);
  if (isFailure(body)) {
    return body;
  }
  trace.stage = STAGES.auth;
  if (ctx.pairThrottle.blocked()) {
    ctx.log.info("pair-failed", { requestId, code: "RATE_LIMITED" });
    return fail("RATE_LIMITED", STAGES.auth);
  }
  const request = validatePairRequest(body.value);
  if (!request.ok) {
    if (request.error === "INVALID_CODE") {
      ctx.pairThrottle.fail();
    }
    ctx.log.info("pair-failed", { requestId, code: request.error });
    return fail(request.error, STAGES.validate);
  }
  const redeemed = redeemPairingCode(
    ctx.db,
    request.value.code,
    request.value.name,
    { randomBytes: ctx.randomBytes, now: ctx.now },
  );
  if (!redeemed.ok) {
    ctx.pairThrottle.fail();
    ctx.log.info("pair-failed", { requestId, code: redeemed.error });
    return fail(redeemed.error, STAGES.auth);
  }
  ctx.log.info("paired", { requestId, id: redeemed.value.deviceId });
  return {
    status: CREATED,
    body: {
      token: redeemed.value.token,
      deviceId: redeemed.value.deviceId,
      apiVersion: sync.apiVersion,
    },
  };
}
