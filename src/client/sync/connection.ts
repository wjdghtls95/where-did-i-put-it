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

const keys = clientConfig.sync.connectionKeys;

/** Nothing is stored as an empty text: the store has no way to delete a small value. */
const NOTHING = "";

/** Keeps the connection, replacing an earlier one. */
export async function saveConnection(
  repo: Repository,
  connection: Connection,
): Promise<void> {
  await repo.putMeta(keys.server, connection.server);
  await repo.putMeta(keys.token, connection.token);
  await repo.putMeta(keys.deviceId, connection.deviceId);
}

/** Forgets the connection, so nothing is sent until the phone is paired again. */
export async function clearConnection(repo: Repository): Promise<void> {
  await repo.putMeta(keys.server, NOTHING);
  await repo.putMeta(keys.token, NOTHING);
  await repo.putMeta(keys.deviceId, NOTHING);
}

/**
 * The saved connection, or nothing when there is none or what is stored cannot be trusted: a
 * missing part, a server address that is not acceptable now, a token that cannot be sent.
 */
export async function loadConnection(
  repo: Repository,
): Promise<Connection | undefined> {
  const [server, token, deviceId] = await Promise.all([
    repo.getMeta(keys.server),
    repo.getMeta(keys.token),
    repo.getMeta(keys.deviceId),
  ]);

  if (
    typeof server !== "string" ||
    typeof token !== "string" ||
    typeof deviceId !== "string" ||
    deviceId === NOTHING ||
    !isUsableToken(token)
  ) {
    return undefined;
  }

  const checked = parseServerUrl(server);

  return checked.ok ? { server: checked.value, token, deviceId } : undefined;
}
