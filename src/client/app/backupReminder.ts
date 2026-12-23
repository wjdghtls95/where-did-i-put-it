import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";
import type { SyncStatus } from "../sync/status";

/** Whether to remind, and why. `never` has no backup at all; `old` has one that is `days` old. */
export type BackupState =
  | { kind: "none" }
  | { kind: "never" }
  | { kind: "old"; days: number };

export type BackupStateInput = {
  /** True when at least one item is saved (and not deleted). */
  hasRecords: boolean;
  lastBackupAt: number | undefined;
  now: number;
  staleAfterMs: number;
  /** True when everything is already on the person's own computer. */
  copiedToServer: boolean;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Whole days from `then` to `now`, never below zero. */
export function daysSince(then: number, now: number): number {
  return Math.max(0, Math.floor((now - then) / MS_PER_DAY));
}

/**
 * Whether the person should be reminded to make a backup file. Nothing to lose, or a copy on their
 * own computer, means no reminder. A backup time in the future (a clock that was wrong) cannot be
 * trusted, so it counts as no backup, which errs on the side of reminding.
 */
export function backupState(input: BackupStateInput): BackupState {
  if (!input.hasRecords || input.copiedToServer) {
    return { kind: "none" };
  }

  const { lastBackupAt, now } = input;

  if (lastBackupAt === undefined || lastBackupAt > now) {
    return { kind: "never" };
  }

  return now - lastBackupAt >= input.staleAfterMs
    ? { kind: "old", days: daysSince(lastBackupAt, now) }
    : { kind: "none" };
}

/** True when the sender is paired and has nothing left to send or to be refused. */
export function isCopiedToServer(status: SyncStatus): boolean {
  return (
    status.configured &&
    status.state !== "needs-pairing" &&
    status.pending === 0 &&
    status.blocked === 0
  );
}

/** When the last backup was made, or nothing if never. */
export async function readLastBackupAt(
  repo: Repository,
): Promise<number | undefined> {
  const value = await repo.getMeta(clientConfig.backupReminder.lastBackupKey);

  return typeof value === "number" ? value : undefined;
}

export async function markBackedUp(
  repo: Repository,
  now: number,
): Promise<void> {
  await repo.putMeta(clientConfig.backupReminder.lastBackupKey, now);
}

/** What became of a backup file: kept through the share sheet, saved as a download, or dropped. */
export type DeliveryOutcome = "shared" | "downloaded" | "cancelled";

/** Counts a backup as made once it was shared or downloaded; a closed share sheet is not one. */
export async function recordDelivery(
  repo: Repository,
  outcome: DeliveryOutcome,
  now: number,
): Promise<void> {
  if (outcome !== "cancelled") {
    await markBackedUp(repo, now);
  }
}
