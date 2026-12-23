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
  /** Resolves when no send is going on, so the switch cannot meet an answer from the old server. */
  idle: () => Promise<void>;
};

/**
 * Makes sure the queue holds everything for the server the phone is about to send to. If the
 * server is not the one the phone last sent to, it has none of what the old one received, so all
 * of it is queued again. Then the server is remembered, even after a disconnect, so a switch that
 * was cut short is finished on the next start.
 */
async function queueForServer(repo: Repository, server: string): Promise<void> {
  const last = await repo.getMeta(clientConfig.sync.lastServerKey);

  // The usual start of a paired phone: nothing to do, and so nothing written.
  if (last === server) {
    return;
  }

  if (typeof last === "string") {
    await queueEverything(repo);
  }

  await repo.putMeta(clientConfig.sync.lastServerKey, server);
}

/**
 * Pairs with the server a pasted or opened link names, keeps the connection, and starts sending
 * to it. Nothing is changed unless pairing worked: a bad link sends nothing, a refused code keeps
 * what was connected before (and keeps sending to it).
 *
 * Once the server has accepted the code, sending is paused and any send in progress is waited
 * for. Only then is the connection saved and the queue filled for the new server, because an
 * answer from the old server that came in later would remove an entry just queued again. Sending
 * resumes, to the new server, at the very end. If saving fails, the earlier connection goes on.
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

  const earlier = await loadConnection(deps.repo);

  deps.sink.use(unconfiguredSink);

  try {
    await deps.idle();
    // Saved first: if this fails the phone has a token it cannot keep, so it must not look connected.
    await saveConnection(deps.repo, paired.value);
    await queueForServer(deps.repo, paired.value.server);
  } catch (error) {
    if (earlier) {
      deps.sink.use(deps.makeSink(earlier));
    }

    throw error;
  }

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

/** How the start of sending went: paired and sending, never paired, or could not be prepared. */
export type RestoreResult = "connected" | "none" | "failed";

/**
 * `restoreConnection` for the start of the app: it never throws. Sending is an extra, so when the
 * store cannot be read or written here (a full phone, for example) the app still opens, the
 * sender stays "not configured", and the caller tells the person in settings. Finding, adding and
 * backing up do not depend on it.
 */
export async function restoreConnectionSafely(
  repo: Repository,
  sink: SwitchableSink,
  makeSink: (connection: Connection) => RemoteSink,
): Promise<RestoreResult> {
  try {
    const connection = await restoreConnection(repo, sink, makeSink);

    return connection ? "connected" : "none";
  } catch {
    // Nothing was switched on (the sink is changed only at the very end), so it stays off.
    return "failed";
  }
}

/**
 * On start: if the phone was paired before, sends to that server again. A switch of server that
 * was cut short (the connection saved, the queue not yet filled again) is finished first.
 */
export async function restoreConnection(
  repo: Repository,
  sink: SwitchableSink,
  makeSink: (connection: Connection) => RemoteSink,
): Promise<Connection | undefined> {
  const connection = await loadConnection(repo);

  if (connection) {
    await queueForServer(repo, connection.server);
    sink.use(makeSink(connection));
  }

  return connection;
}
