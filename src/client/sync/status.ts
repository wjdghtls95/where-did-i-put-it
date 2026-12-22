/** The keys of the small values the sender keeps in the store. */
export const META_KEYS = {
  lastSuccessAt: "lastSuccessAt",
  lastLatencyMs: "lastLatencyMs",
} as const;

export type SyncState =
  | "not-configured"
  | "idle"
  | "syncing"
  | "offline"
  | "needs-pairing";

/** What the screen shows about sending. */
export type SyncStatus = {
  configured: boolean;
  state: SyncState;
  /** Items waiting to be sent (not counting blocked ones). */
  pending: number;
  /** Items the server refused for good; they wait for a person. */
  blocked: number;
  lastSuccessAt?: number;
  /** How long the last record took from being saved to being received, in milliseconds. */
  lastLatencyMs?: number;
};

/** What one run of sending did. */
export type FlushReport = {
  state: SyncState;
  sent: number;
  /** Items left that the server refused for good. */
  blocked: number;
  /** Entries dropped because the item they name is no longer stored. */
  skipped: number;
  /** Items still waiting to be sent. */
  remaining: number;
};
