export type OutboxKind = "photo" | "place" | "record";
/** `pending` is waiting to be sent; `blocked` was refused for good and waits for a person. */
export type OutboxState = "pending" | "blocked";

/**
 * One thing waiting to be sent to the server. It names the item but does not hold it: the item
 * is read from the store at the moment it is sent, so the newest version always goes.
 */
export type OutboxEntry = {
  /** `kind:id`, so saving the same item again replaces its entry instead of adding a second. */
  key: string;
  kind: OutboxKind;
  id: string;
  /** The item's `updatedAt` when it was queued. Tells a re-queued item from the one that was sent. */
  version: number;
  attempts: number;
  state: OutboxState;
  lastError?: string;
};

/** What a failed or repeated try changes on an entry. */
export type OutboxChange = {
  attempts: number;
  state: OutboxState;
  lastError?: string;
};

/** Photos never change once saved, so they all share one version. */
export const PHOTO_VERSION = 0;

export const outboxKey = (kind: OutboxKind, id: string): string =>
  `${kind}:${id}`;

/** A fresh entry: nothing tried yet, waiting to be sent. */
export function newOutboxEntry(
  kind: OutboxKind,
  id: string,
  version: number,
): OutboxEntry {
  return {
    key: outboxKey(kind, id),
    kind,
    id,
    version,
    attempts: 0,
    state: "pending",
  };
}

/** Applies a change to an entry. A change without an error clears the old error. */
export function applyChange(
  entry: OutboxEntry,
  change: OutboxChange,
): OutboxEntry {
  const { lastError: _dropped, ...rest } = entry;
  return {
    ...rest,
    attempts: change.attempts,
    state: change.state,
    ...(change.lastError === undefined ? {} : { lastError: change.lastError }),
  };
}
