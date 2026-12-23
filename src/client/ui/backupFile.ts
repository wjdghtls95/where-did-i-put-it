import type { BackupError, BackupFile } from "../../shared/backup/format";
import { parseBackup } from "../../shared/backup/parse";
import type { Result } from "../../shared/domain/records";
import { type ImportSummary, importBackup } from "../app/backupRestore";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";

/** Why a file could not be brought back: a problem with the file itself, or with reading it. */
export type ImportError =
  | BackupError
  | { code: "FILE_TOO_BIG" }
  | { code: "READ_FAILED" };

/** Only what is used of a file the browser hands over, so a test needs no real file. */
export type ReadableFile = { size: number; text(): Promise<string> };

const DATE_DIGITS = 2;
const MONTH_OFFSET = 1;

/** The name of a backup file made at `now`, with the local date so files of different days differ. */
export function backupFileName(now: number): string {
  const date = new Date(now);
  const pad = (n: number) => String(n).padStart(DATE_DIGITS, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + MONTH_OFFSET)}-${pad(date.getDate())}`;

  return `${clientConfig.backup.fileNamePrefix}-${day}${clientConfig.backup.fileExtension}`;
}

/** The text that is saved in a backup file. */
export function backupToText(file: BackupFile): string {
  return JSON.stringify(file);
}

/**
 * Reads a chosen file and merges it into the stored data. Everything is checked before anything
 * is written, so a wrong file changes nothing.
 */
export async function importFromFile(
  repo: Repository,
  file: ReadableFile,
): Promise<Result<ImportSummary, ImportError>> {
  // The size is checked first: reading a huge file into memory is what must not happen.
  if (file.size > clientConfig.backup.maxFileBytes) {
    return { ok: false, error: { code: "FILE_TOO_BIG" } };
  }

  let text: string;

  try {
    text = await file.text();
  } catch {
    return { ok: false, error: { code: "READ_FAILED" } };
  }

  const backup = parseBackup(text);

  if (!backup.ok) {
    return backup;
  }

  return { ok: true, value: await importBackup(repo, backup.value) };
}
