import { sharedConfig } from "../../shared/config";
import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord, Result } from "../../shared/domain/records";
import { clientConfig } from "../config";
import {
  type RemoteSink,
  type SinkOutcome,
  type SinkResult,
  sinkFailure,
} from "./sink";

const { headers: names, http: STATUS } = sharedConfig.sync;

/** The only server addresses that may use plain http: this computer itself (for development). */
const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];
const OUTCOMES: readonly SinkOutcome[] = [
  "created",
  "updated",
  "already-had",
  "stale",
];
const WAIT_FOR_REFERENCE = "MISSING_REFERENCE";

export type HttpSinkDeps = {
  /** The server's address, such as https://my-mac.example.ts.net:8443 */
  baseUrl: string;
  token: string;
  fetch: typeof globalThis.fetch;
  /** The sha256 of a photo's bytes as hex. Passed in so a test does not need the browser's. */
  sha256: (bytes: ArrayBuffer) => Promise<string>;
  timeoutMs?: number;
};

/**
 * Checks a server address and returns it without a path or trailing slash. Only https is accepted
 * (the token travels in every request), except for this computer, which is for development.
 */
export function parseServerUrl(text: string): Result<string, "INVALID_URL"> {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return { ok: false, error: "INVALID_URL" };
  }
  const local = LOCAL_HOSTS.includes(url.hostname);
  const schemeOk =
    url.protocol === "https:" || (url.protocol === "http:" && local);
  if (!schemeOk || url.username !== "" || url.password !== "") {
    return { ok: false, error: "INVALID_URL" };
  }
  return { ok: true, value: url.origin };
}

const fromBody = async (
  response: Response,
): Promise<{ [key: string]: unknown }> => {
  try {
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null
      ? (body as { [key: string]: unknown })
      : {};
  } catch {
    return {};
  }
};

/** Turns the server's answer into what the sending engine understands. */
async function toResult(response: Response): Promise<SinkResult> {
  const { status } = response;
  const body = await fromBody(response);

  if (status === STATUS.ok || status === STATUS.created) {
    const outcome = body.status;
    return OUTCOMES.includes(outcome as SinkOutcome)
      ? { ok: true, outcome: outcome as SinkOutcome }
      : sinkFailure("retry", "BAD_RESPONSE");
  }
  if (status === STATUS.unauthorized) {
    return sinkFailure("unauthorized");
  }
  const code = typeof body.error === "string" ? body.error : `HTTP_${status}`;
  if (status === STATUS.conflict && code === WAIT_FOR_REFERENCE) {
    return sinkFailure("retry", code);
  }
  if (
    status === STATUS.badRequest ||
    status === STATUS.tooBig ||
    status === STATUS.conflict
  ) {
    return sinkFailure("rejected", code);
  }
  // Anything else (404, 405, 415, 5xx, redirects): this is not the server we expect or it is
  // unwell. Stop for now instead of blocking items that may be fine.
  return sinkFailure("offline");
}

/** Sends to the user's own server over https. Every problem becomes a `SinkResult`; nothing throws. */
export function createHttpSink(deps: HttpSinkDeps): RemoteSink {
  const base = deps.baseUrl.replace(/\/+$/, "");
  const timeoutMs = deps.timeoutMs ?? clientConfig.sync.sendTimeoutMs;
  const auth = { authorization: `Bearer ${deps.token}` };

  async function put(
    kind: "photos" | "places" | "records",
    id: string,
    headers: Record<string, string>,
    body: ArrayBuffer | string,
  ): Promise<SinkResult> {
    try {
      const response = await deps.fetch(
        `${base}/${kind}/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          headers: { ...auth, ...headers },
          body,
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
      return await toResult(response);
    } catch {
      return sinkFailure("offline");
    }
  }

  const json = { [names.contentType]: "application/json" };

  return {
    isConfigured: () => true,
    async putPhoto(photo: Photo) {
      const sha256 = await deps.sha256(photo.data);
      return put(
        "photos",
        photo.id,
        {
          [names.contentType]: photo.mime,
          [names.sha256]: sha256,
          [names.width]: String(photo.width),
          [names.height]: String(photo.height),
          [names.createdAt]: String(photo.createdAt),
        },
        photo.data,
      );
    },
    putPlace: (place: Place) =>
      put("places", place.id, json, JSON.stringify(place)),
    putRecord: (record: ItemRecord) =>
      put("records", record.id, json, JSON.stringify(record)),
  };
}
