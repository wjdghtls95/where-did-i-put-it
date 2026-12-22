import { clientConfig } from "../config";
import type { OutboxEntry, OutboxKind } from "../storage/outbox";
import type { Repository } from "../storage/repository";
import type { RemoteSink, SinkResult } from "./sink";
import {
  type FlushReport,
  META_KEYS,
  type SyncState,
  type SyncStatus,
} from "./status";

/** Photos go first, then places, then records, so the server already has what a record points at. */
const KIND_ORDER: Record<OutboxKind, number> = {
  photo: 0,
  place: 1,
  record: 2,
};

const ERROR = {
  offline: "OFFLINE",
  unauthorized: "UNAUTHORIZED",
  exception: "EXCEPTION",
  timeout: "TIMEOUT",
} as const;

export type SyncerDeps = {
  repo: Repository;
  sink: RemoteSink;
  now: () => number;
  /** Resolves after the given milliseconds. Passed in so a test does not have to wait. */
  delay: (ms: number) => Promise<void>;
  sendTimeoutMs?: number;
};

export type Syncer = {
  /** Sends what is waiting. Calls made while a run is going on share that run. */
  flush(): Promise<FlushReport>;
  /** Asks for a run: if one is going on, exactly one more follows it. */
  requestFlush(): Promise<FlushReport>;
  /** Resolves when no run is going on and none is waiting to start. */
  idle(): Promise<void>;
  /** Makes refused items wait to be sent again, with their tries reset. */
  retryBlocked(): Promise<void>;
  status(): Promise<SyncStatus>;
};

const byOrder = (a: OutboxEntry, b: OutboxEntry) =>
  KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.key.localeCompare(b.key);

type Loaded =
  | {
      kind: "photo" | "place" | "record";
      send: () => Promise<SinkResult>;
      updatedAt?: number;
    }
  | undefined;

export function createSyncer(deps: SyncerDeps): Syncer {
  const { repo, sink, now, delay } = deps;
  const sendTimeoutMs = deps.sendTimeoutMs ?? clientConfig.sync.sendTimeoutMs;

  let running: Promise<FlushReport> | undefined;
  let rerun = false;
  let lastState: SyncState | undefined;

  /** Reads the item an entry names, as it is right now, and prepares the send. */
  async function load(entry: OutboxEntry): Promise<Loaded> {
    if (entry.kind === "photo") {
      const photo = await repo.getPhoto(entry.id);
      return photo && { kind: "photo", send: () => sink.putPhoto(photo) };
    }
    if (entry.kind === "place") {
      const place = await repo.getPlace(entry.id);
      return place && { kind: "place", send: () => sink.putPlace(place) };
    }
    const record = await repo.getRecord(entry.id);
    return (
      record && {
        kind: "record",
        updatedAt: record.updatedAt,
        send: () => sink.putRecord(record),
      }
    );
  }

  /** Runs one send, turning an exception or a silence into an ordinary "offline" answer. */
  async function attempt(
    send: () => Promise<SinkResult>,
  ): Promise<{ result: SinkResult; error?: string }> {
    const silence = delay(sendTimeoutMs).then(() => "timeout" as const);
    try {
      const winner = await Promise.race([send(), silence]);
      if (winner === "timeout") {
        return {
          result: { ok: false, failure: { kind: "offline" } },
          error: ERROR.timeout,
        };
      }
      return { result: winner };
    } catch {
      return {
        result: { ok: false, failure: { kind: "offline" } },
        error: ERROR.exception,
      };
    }
  }

  async function counts(): Promise<{ pending: number; blocked: number }> {
    const entries = await repo.listOutbox();
    const blocked = entries.filter((e) => e.state === "blocked").length;
    return { pending: entries.length - blocked, blocked };
  }

  async function run(): Promise<FlushReport> {
    let sent = 0;
    let skipped = 0;
    let state: SyncState = "idle";

    if (!sink.isConfigured()) {
      state = "not-configured";
    } else {
      const entries = (await repo.listOutbox())
        .filter((e) => e.state === "pending")
        .sort(byOrder);
      for (const entry of entries) {
        const item = await load(entry);
        if (item === undefined) {
          await repo.removeOutbox(entry.key, entry.version);
          skipped += 1;
          continue;
        }
        const { result, error } = await attempt(item.send);
        if (result.ok) {
          const received = now();
          await repo.removeOutbox(entry.key, entry.version);
          await repo.putMeta(META_KEYS.lastSuccessAt, received);
          if (item.updatedAt !== undefined) {
            await repo.putMeta(
              META_KEYS.lastLatencyMs,
              Math.max(0, received - item.updatedAt),
            );
          }
          sent += 1;
          continue;
        }
        const { failure } = result;
        const tries = entry.attempts + 1;
        if (failure.kind === "offline" || failure.kind === "unauthorized") {
          await repo.markOutbox(entry.key, entry.version, {
            attempts: tries,
            state: "pending",
            lastError:
              error ??
              (failure.kind === "offline" ? ERROR.offline : ERROR.unauthorized),
          });
          state = failure.kind === "offline" ? "offline" : "needs-pairing";
          break;
        }
        await repo.markOutbox(entry.key, entry.version, {
          attempts: tries,
          state: failure.kind === "rejected" ? "blocked" : "pending",
          lastError: failure.code,
        });
      }
    }

    lastState = state;
    const { pending, blocked } = await counts();
    return { state, sent, blocked, skipped, remaining: pending };
  }

  function flush(): Promise<FlushReport> {
    if (running === undefined) {
      const current = run().finally(() => {
        running = undefined;
      });
      running = current;
    }
    return running;
  }

  async function chain(): Promise<void> {
    while (running !== undefined || rerun) {
      if (running !== undefined) {
        await running.catch(() => undefined);
      } else {
        rerun = false;
        await flush().catch(() => undefined);
      }
    }
  }

  return {
    flush,
    requestFlush() {
      if (running === undefined) {
        return flush();
      }
      rerun = true;
      return running;
    },
    idle: chain,
    async retryBlocked() {
      for (const entry of await repo.listOutbox()) {
        if (entry.state === "blocked") {
          await repo.markOutbox(entry.key, entry.version, {
            attempts: 0,
            state: "pending",
          });
        }
      }
    },
    async status() {
      const { pending, blocked } = await counts();
      const configured = sink.isConfigured();
      const state: SyncState =
        running !== undefined
          ? "syncing"
          : configured
            ? lastState === undefined || lastState === "not-configured"
              ? "idle"
              : lastState
            : "not-configured";
      const lastSuccessAt = await repo.getMeta(META_KEYS.lastSuccessAt);
      const lastLatencyMs = await repo.getMeta(META_KEYS.lastLatencyMs);
      return {
        configured,
        state,
        pending,
        blocked,
        ...(typeof lastSuccessAt === "number" && { lastSuccessAt }),
        ...(typeof lastLatencyMs === "number" && { lastLatencyMs }),
      };
    },
  };
}
