import { describe, expect, test } from "vitest";
import {
  type BackupStateInput,
  backupState,
  daysSince,
  markBackedUp,
  readLastBackupAt,
  recordDelivery,
} from "../../../src/client/app/backupReminder";
import { clientConfig } from "../../../src/client/config";
import { createMemoryRepository } from "../../../src/client/storage/memory";

const DAY = 24 * 60 * 60 * 1000;
const now = 100 * DAY;
const base: BackupStateInput = {
  hasRecords: true,
  lastBackupAt: undefined,
  now,
  staleAfterMs: 7 * DAY,
};

describe("backupState", () => {
  test("a phone with nothing saved is never reminded", () => {
    expect(backupState({ ...base, hasRecords: false })).toEqual({
      kind: "none",
    });
  });

  test("a phone with items and no backup yet is told it has never backed up", () => {
    expect(backupState(base)).toEqual({ kind: "never" });
  });

  test("a recent backup needs no reminder", () => {
    expect(backupState({ ...base, lastBackupAt: now - 1 })).toEqual({
      kind: "none",
    });
    expect(backupState({ ...base, lastBackupAt: now - 7 * DAY + 1 })).toEqual({
      kind: "none",
    });
  });

  test("a backup that is exactly as old as the limit is old", () => {
    expect(backupState({ ...base, lastBackupAt: now - 7 * DAY })).toEqual({
      kind: "old",
      days: 7,
    });
  });

  test("an older backup says how many whole days ago it was", () => {
    expect(
      backupState({ ...base, lastBackupAt: now - 12 * DAY - 5000 }),
    ).toEqual({ kind: "old", days: 12 });
  });

  test("a backup time in the future (a wrong clock) is not trusted: it counts as never", () => {
    expect(backupState({ ...base, lastBackupAt: now + DAY })).toEqual({
      kind: "never",
    });
  });

  test("a copy on the person's own computer does not stop the reminder: the app cannot restore from it", () => {
    // The input has no such field on purpose. Until the app can load records back from the
    // computer, the backup file is the only way to bring them back, so everyone is asked for one.
    expect(Object.keys(base).sort()).toEqual([
      "hasRecords",
      "lastBackupAt",
      "now",
      "staleAfterMs",
    ]);
    expect(backupState(base)).toEqual({ kind: "never" });
  });

  test("a phone with nothing saved and a very old backup is still not reminded", () => {
    expect(
      backupState({ ...base, hasRecords: false, lastBackupAt: now - 90 * DAY }),
    ).toEqual({ kind: "none" });
  });
});

describe("daysSince", () => {
  test("counts whole days", () => {
    expect(daysSince(now - 3 * DAY - 1, now)).toBe(3);
    expect(daysSince(now - DAY, now)).toBe(1);
    expect(daysSince(now - DAY + 1, now)).toBe(0);
  });

  test("never goes below zero", () => {
    expect(daysSince(now + 5 * DAY, now)).toBe(0);
  });
});

describe("remembering the last backup", () => {
  test("nothing is remembered at first", async () => {
    expect(await readLastBackupAt(createMemoryRepository())).toBeUndefined();
  });

  test("the time of a backup is remembered, and a later one replaces it", async () => {
    const repo = createMemoryRepository();

    await markBackedUp(repo, 10);
    await markBackedUp(repo, 20);

    expect(await readLastBackupAt(repo)).toBe(20);
  });

  test("a stored value that is not a time counts as nothing", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta(clientConfig.backupReminder.lastBackupKey, "last week");

    expect(await readLastBackupAt(repo)).toBeUndefined();
  });

  test.each(["shared", "downloaded"] as const)(
    "a backup that was %s counts as made",
    async (result) => {
      const repo = createMemoryRepository();

      await recordDelivery(repo, result, 42);

      expect(await readLastBackupAt(repo)).toBe(42);
    },
  );

  test("a share sheet that was closed does not count: no file was kept", async () => {
    const repo = createMemoryRepository();

    await recordDelivery(repo, "cancelled", 42);

    expect(await readLastBackupAt(repo)).toBeUndefined();
  });

  test("a closed share sheet leaves an earlier backup time alone", async () => {
    const repo = createMemoryRepository();
    await markBackedUp(repo, 10);

    await recordDelivery(repo, "cancelled", 99);

    expect(await readLastBackupAt(repo)).toBe(10);
  });
});
