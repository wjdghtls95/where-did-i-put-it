import { describe, expect, test } from "vitest";
import { clientConfig } from "../../../src/client/config";
import { createMemoryRepository } from "../../../src/client/storage/memory";
import {
  backupFileName,
  backupToText,
  importFromFile,
} from "../../../src/client/ui/backupFile";
import { sharedConfig } from "../../../src/shared/config";

/** A file as the browser hands it over: only its size and its text are used. */
const fileOf = (text: string, size = text.length) => ({
  size,
  text: async () => text,
});

const emptyBackupText = JSON.stringify({
  format: sharedConfig.backup.format,
  version: sharedConfig.backup.version,
  createdAt: 1,
  includesPhotos: true,
  places: [],
  records: [],
  photos: [],
});

describe("backupFileName", () => {
  test("carries the local date, so files made on different days do not collide", () => {
    const name = backupFileName(new Date(2026, 11, 3, 15, 0).getTime());

    expect(name).toBe(
      `${clientConfig.backup.fileNamePrefix}-2026-12-03${clientConfig.backup.fileExtension}`,
    );
  });

  test("pads a single digit month and day", () => {
    expect(backupFileName(new Date(2027, 0, 5).getTime())).toContain(
      "2027-01-05",
    );
  });
});

describe("backupToText", () => {
  test("writes plain JSON that can be read back", () => {
    const text = backupToText({
      format: sharedConfig.backup.format,
      version: sharedConfig.backup.version,
      createdAt: 1,
      includesPhotos: false,
      places: [],
      records: [],
      photos: [],
    });

    expect(JSON.parse(text).format).toBe(sharedConfig.backup.format);
  });
});

describe("importFromFile", () => {
  test("imports a good file and reports what it wrote", async () => {
    const repo = createMemoryRepository();

    const result = await importFromFile(repo, fileOf(emptyBackupText));

    expect(result).toEqual({
      ok: true,
      value: { places: 0, records: 0, photos: 0, skippedRecords: 0 },
    });
  });

  test("refuses a file over the size limit without reading it", async () => {
    const repo = createMemoryRepository();
    let read = false;

    const result = await importFromFile(repo, {
      size: clientConfig.backup.maxFileBytes + 1,
      text: async () => {
        read = true;

        return emptyBackupText;
      },
    });

    expect(result).toEqual({ ok: false, error: { code: "FILE_TOO_BIG" } });
    expect(read).toBe(false);
  });

  test("accepts a file of exactly the size limit", async () => {
    const repo = createMemoryRepository();

    const result = await importFromFile(
      repo,
      fileOf(emptyBackupText, clientConfig.backup.maxFileBytes),
    );

    expect(result.ok).toBe(true);
  });

  test("reports a file that cannot be read", async () => {
    const repo = createMemoryRepository();

    const result = await importFromFile(repo, {
      size: 10,
      text: async () => {
        throw new Error("gone");
      },
    });

    expect(result).toEqual({ ok: false, error: { code: "READ_FAILED" } });
  });

  test("reports a file that is not a backup, and writes nothing", async () => {
    const repo = createMemoryRepository();

    const result = await importFromFile(repo, fileOf("not json at all"));

    expect(result).toEqual({ ok: false, error: { code: "BACKUP_NOT_JSON" } });
    expect(await repo.listOutbox()).toEqual([]);
  });

  test("reports where a damaged backup is wrong, and writes nothing", async () => {
    const repo = createMemoryRepository();
    const damaged = JSON.stringify({
      ...JSON.parse(emptyBackupText),
      records: [{ id: "r1" }],
    });

    const result = await importFromFile(repo, fileOf(damaged));

    expect(result).toEqual({
      ok: false,
      error: { code: "BACKUP_INVALID", where: "records[0]" },
    });
    expect(await repo.listRecords()).toEqual([]);
  });
});
