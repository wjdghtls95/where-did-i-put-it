import type { Result } from "../../shared/domain/records";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";
import {
  type Connection,
  clearConnection,
  loadConnection,
  saveConnection,
} from "./connection";
import { type PairError, pairWithServer } from "./pair";
import { type PairingLinkError, parsePairingLink } from "./pairingLink";
import { queueEverything } from "./requeue";
import { type RemoteSink, unconfiguredSink } from "./sink";
import type { SwitchableSink } from "./switchableSink";

export type ConnectDeps = {
  repo: Repository;
  sink: SwitchableSink;
  fetch: typeof globalThis.fetch;
  /** Builds the sink that sends to the paired server. */
  makeSink: (connection: Connection) => RemoteSink;
  /** The name this phone gets in the server's list of devices. */
  deviceName: string;
};

/**
 * Pairs with the server a pasted or opened link names, keeps the connection, and starts sending
 * to it. Nothing is changed unless every step before it worked: a bad link sends nothing, a
 * refused code keeps what was connected before, and sending starts only once the connection is saved.
 */
export async function connectWithLink(
  deps: ConnectDeps,
  text: string,
): Promise<Result<Connection, PairingLinkError | PairError>> {
  const link = parsePairingLink(text);

  if (!link.ok) {
    return link;
  }

  const paired = await pairWithServer(
    { fetch: deps.fetch },
    link.value,
    deps.deviceName,
  );

  if (!paired.ok) {
    return paired;
  }

  // Saved first: if this fails the phone has a token it cannot keep, so it must not look connected.
  await saveConnection(deps.repo, paired.value);

  // A server the phone has not sent to before has none of what the old one received.
  const lastServer = await deps.repo.getMeta(clientConfig.sync.lastServerKey);

  if (typeof lastServer === "string" && lastServer !== paired.value.server) {
    await queueEverything(deps.repo);
  }

  await deps.repo.putMeta(clientConfig.sync.lastServerKey, paired.value.server);
  deps.sink.use(deps.makeSink(paired.value));

  return paired;
}

/**
 * Forgets the server and stops sending. What is waiting to be sent stays, and goes out after the
 * next pairing. The server still lists this phone until its owner revokes it there.
 */
export async function disconnect(
  repo: Repository,
  sink: SwitchableSink,
): Promise<void> {
  await clearConnection(repo);
  sink.use(unconfiguredSink);
}

/** On start: if the phone was paired before, sends to that server again. */
export async function restoreConnection(
  repo: Repository,
  sink: SwitchableSink,
  makeSink: (connection: Connection) => RemoteSink,
): Promise<Connection | undefined> {
  const connection = await loadConnection(repo);

  if (connection) {
    sink.use(makeSink(connection));
  }

  return connection;
}
