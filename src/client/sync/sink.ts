import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";

/** What the server did with something it was sent. All four mean "it is there now". */
export type SinkOutcome = "created" | "updated" | "already-had" | "stale";

/**
 * Why a send did not work, and what that means for the queue:
 * - `offline`: no connection, a timeout or a server error. Try again later; stop for now.
 * - `unauthorized`: the token is not accepted. Stop; the phone must be paired again.
 * - `rejected`: the server refused this item for good. Block it; carry on with the others.
 * - `retry`: not refused for good, for example a place it needs has not arrived. Try later; carry on.
 */
export type SinkFailure =
  | { kind: "offline" }
  | { kind: "unauthorized" }
  | { kind: "rejected"; code: string }
  | { kind: "retry"; code: string };

export type SinkResult =
  | { ok: true; outcome: SinkOutcome }
  | { ok: false; failure: SinkFailure };

/** Where saved items are sent. The real one (over the network) comes in a later step. */
export interface RemoteSink {
  /** False when no server is set up, so nothing is tried. */
  isConfigured(): boolean;
  putPhoto(photo: Photo): Promise<SinkResult>;
  putPlace(place: Place): Promise<SinkResult>;
  putRecord(record: ItemRecord): Promise<SinkResult>;
}

export function sinkFailure(kind: "offline" | "unauthorized"): SinkResult;
export function sinkFailure(
  kind: "rejected" | "retry",
  code: string,
): SinkResult;
export function sinkFailure(kind: SinkFailure["kind"], code = ""): SinkResult {
  if (kind === "rejected" || kind === "retry") {
    return { ok: false, failure: { kind, code } };
  }
  return { ok: false, failure: { kind } };
}

/** The sink used while no server is set up: it is not configured, so it is never asked to send. */
export const unconfiguredSink: RemoteSink = {
  isConfigured: () => false,
  putPhoto: async () => sinkFailure("offline"),
  putPlace: async () => sinkFailure("offline"),
  putRecord: async () => sinkFailure("offline"),
};
