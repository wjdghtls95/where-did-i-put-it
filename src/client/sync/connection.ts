import { parseServerUrl } from "../../shared/contract/serverUrl";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";

/** What the phone needs to talk to its server: where it is, and the key it gave out. */
export type Connection = { server: string; token: string; deviceId: string };

/**
 * A token goes into a request header, so it may not hold spaces or commas (the server cuts there).
 * Checked on the way in and on the way out, so a damaged value is not sent.
 */
export const isUsableToken = (token: string): boolean =>
  /^[^\s,]+$/.test(token);

const key = clientConfig.sync.connectionKey;

/** Nothing is stored as an empty text: the store has no way to delete a small value. */
const NOTHING = "";

/**
 * Keeps the connection, replacing an earlier one. The three parts are one stored value, written in
 * one step: if the write fails the earlier connection stays whole, and a server can never be
 * paired with the token of another one.
 */
export async function saveConnection(
  repo: Repository,
  connection: Connection,
): Promise<void> {
  const { server, token, deviceId } = connection;

  await repo.putMeta(key, JSON.stringify({ server, token, deviceId }));
}

/** Forgets the connection, token included, so nothing is sent until the phone is paired again. */
export async function clearConnection(repo: Repository): Promise<void> {
  await repo.putMeta(key, NOTHING);
}

/** The text field `name` of an object, or nothing if it is not text. */
function textOf(
  body: Record<string, unknown>,
  name: string,
): string | undefined {
  const value = body[name];

  return typeof value === "string" ? value : undefined;
}

/**
 * The saved connection, or nothing when there is none or what is stored cannot be trusted: text
 * that is not the expected shape, a server address that is not acceptable now, a token that cannot
 * be sent.
 */
export async function loadConnection(
  repo: Repository,
): Promise<Connection | undefined> {
  const stored = await repo.getMeta(key);

  if (typeof stored !== "string" || stored === NOTHING) {
    return undefined;
  }

  let body: unknown;

  try {
    body = JSON.parse(stored);
  } catch {
    return undefined;
  }

  // An array passes this too, but it has no `server`, so it is refused below like any other shape.
  if (typeof body !== "object" || body === null) {
    return undefined;
  }

  const fields = body as Record<string, unknown>;
  const server = textOf(fields, "server");
  const token = textOf(fields, "token");
  const deviceId = textOf(fields, "deviceId");

  if (
    server === undefined ||
    token === undefined ||
    deviceId === undefined ||
    deviceId === NOTHING ||
    !isUsableToken(token)
  ) {
    return undefined;
  }

  const checked = parseServerUrl(server);

  return checked.ok ? { server: checked.value, token, deviceId } : undefined;
}
