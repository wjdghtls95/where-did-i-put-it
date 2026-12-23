import { recordDelivery } from "../app/backupReminder";
import { toStorageError } from "../storage/errors";
import type { Repository } from "../storage/repository";
import { importFromFile, makeBackupFile } from "./backupFile";
import { el } from "./dom";
import {
  backupErrorMessage,
  backupTooBigMessage,
  deliveredMessage,
  importSummaryMessage,
  storageMessage,
  texts,
} from "./messages";
import { deliverBackup, downloadFile } from "./shareBackup";

/**
 * The backup card in settings: "make a backup" (share sheet, or a download), and "load a backup"
 * (merges a chosen file into what is stored). `onChanged` runs after data was brought in, so the
 * lists and the sender can pick it up.
 */
export function setupBackupPanel(
  repo: Repository,
  onChanged: () => Promise<void>,
  /** Runs after a backup was shared or downloaded, so the "last backup" line and the reminder follow. */
  onBackedUp: () => Promise<void>,
): void {
  const makeButton = el<HTMLButtonElement>("backup-export");
  const loadButton = el<HTMLButtonElement>("backup-import");
  const withPhotos = el<HTMLInputElement>("backup-photos");
  const chooser = el<HTMLInputElement>("backup-file");
  const status = el<HTMLParagraphElement>("backup-status");

  /** Both buttons are off while one job runs, so two cannot overlap. */
  const busy = (on: boolean) => {
    makeButton.disabled = on;
    loadButton.disabled = on;
  };

  makeButton.addEventListener("click", async () => {
    busy(true);
    status.textContent = texts.backupMaking;

    try {
      const made = await makeBackupFile(repo, {
        includePhotos: withPhotos.checked,
        now: Date.now(),
      });

      // Too big to load again: say so, instead of handing out a file this app would refuse.
      if (!made.ok) {
        status.textContent = backupTooBigMessage(withPhotos.checked);

        return;
      }

      const result = await deliverBackup(
        made.value,
        { navigator, download: (f) => downloadFile(f) },
        texts.backupShareTitle,
      );

      status.textContent = deliveredMessage(result);
      await recordDelivery(repo, result, Date.now());
      await onBackedUp();
    } catch (err) {
      status.textContent = storageMessage(toStorageError(err).kind);
    } finally {
      busy(false);
    }
  });

  // The chooser stays on the page: iOS can drop one that is made and discarded on the spot.
  loadButton.addEventListener("click", () => chooser.click());

  chooser.addEventListener("change", async () => {
    const file = chooser.files?.[0];

    // Reset, so choosing the same file again still counts as a change.
    chooser.value = "";

    if (!file) {
      return;
    }

    busy(true);
    status.textContent = texts.backupLoading;

    try {
      const result = await importFromFile(repo, file);

      if (result.ok) {
        status.textContent = importSummaryMessage(result.value);
        await onChanged();
      } else {
        status.textContent = backupErrorMessage(result.error);
      }
    } catch (err) {
      status.textContent = storageMessage(toStorageError(err).kind);
    } finally {
      busy(false);
    }
  });
}
