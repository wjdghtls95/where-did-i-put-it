import { sharedConfig } from "../../shared/config";
import type { Result } from "../../shared/domain/records";
import { clientConfig } from "../config";
import { type Connection, isUsableToken } from "./connection";
import type { PairingLink } from "./pairingLink";

/**
 * Why pairing did not work:
 * - `CODE_REJECTED`: the code is wrong, already used, or older than its 10 minutes.
 * - `TOO_MANY_TRIES`: the server is refusing for a while after many wrong codes.
 * - `UNREACHABLE`: no connection, a timeout, or the server is unwell. Trying again may work.
 * - `BAD_ANSWER`: something answered, but not like this app's server.
 * - `VERSION_MISMATCH`: this app's server, but of another API version (the app or the server is
     out of date). Nothing is connected, because what is sent might not be understood.
 */
export type PairError =
  | "CODE_REJECTED"
  | "TOO_MANY_TRIES"
  | "UNREACHABLE"
  | "BAD_ANSWER"
  | "VERSION_MISMATCH";

export type PairDeps = {
  fetch: typeof globalThis.fetch;
  timeoutMs?: number;
};

const { http: STATUS, headers: names } = sharedConfig.sync;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR_FROM = 500;

/** The token and device id out of the server's answer, if it has the right shape. */
function connectionFrom(server: string, body: unknown): Connection | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }

  const { token, deviceId } = body as Record<string, unknown>;

  if (
    typeof token !== "string" ||
    !isUsableToken(token) ||
    typeof deviceId !== "string" ||
    deviceId === ""
  ) {
    return undefined;
  }

  return { server, token, deviceId };
}

/**
 * Trades the one-time code for a token. Never throws: every problem is a `PairError`. The request
 * carries no cookies and does not follow a redirect, so the code goes only to the address in the link.
 */
export async function pairWithServer(
  deps: PairDeps,
  link: PairingLink,
  deviceName: string,
): Promise<Result<Connection, PairError>> {
  let response: Response;

  try {
    response = await deps.fetch(`${link.server}/pair`, {
      method: "POST",
      headers: { [names.contentType]: "application/json" },
      body: JSON.stringify({ code: link.code, name: deviceName }),
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(
        deps.timeoutMs ?? clientConfig.sync.pairTimeoutMs,
      ),
    });
  } catch {
    return { ok: false, error: "UNREACHABLE" };
  }

  if (response.status === STATUS.unauthorized) {
    return { ok: false, error: "CODE_REJECTED" };
  }

  if (response.status === TOO_MANY_REQUESTS) {
    return { ok: false, error: "TOO_MANY_TRIES" };
  }

  if (response.status >= SERVER_ERROR_FROM) {
    return { ok: false, error: "UNREACHABLE" };
  }

  if (response.status !== STATUS.created && response.status !== STATUS.ok) {
    return { ok: false, error: "BAD_ANSWER" };
  }

  let body: unknown;

  try {
    body = await response.json();
  } catch {
    return { ok: false, error: "BAD_ANSWER" };
  }

  const connection = connectionFrom(link.server, body);

  if (connection === undefined) {
    return { ok: false, error: "BAD_ANSWER" };
  }

  // Checked after the shape: an answer that names no version at all is not this app's server.
  const { apiVersion } = body as Record<string, unknown>;

  if (typeof apiVersion !== "number") {
    return { ok: false, error: "BAD_ANSWER" };
  }

  return apiVersion === sharedConfig.sync.apiVersion
    ? { ok: true, value: connection }
    : { ok: false, error: "VERSION_MISMATCH" };
}
