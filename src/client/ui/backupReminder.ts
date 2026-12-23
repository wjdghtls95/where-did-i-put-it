import {
  backupState,
  isCopiedToServer,
  readLastBackupAt,
} from "../app/backupReminder";
import { hasSavedRecords } from "../app/installHint";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";
import type { SyncStatus } from "../sync/status";
import { el } from "./dom";
import { backupReminderTexts, lastBackupLine } from "./messages";

export type BackupReminderDeps = {
  repo: Repository;
  /** What the sender says now, to know whether everything is already on the person's computer. */
  syncStatus: () => Promise<SyncStatus>;
  /** Opens the settings screen, where the backup is made. */
  goToSettings: () => void;
  now: () => number;
};

/**
 * Two things about backups: the line "last backup: 3 days ago" in the backup card, and a card above
 * the screens that asks for a backup when items are saved and none is recent. It gives way to the
 * install hint, so only one notice is on the screen at a time.
 */
export function setupBackupReminder(deps: BackupReminderDeps): {
  /** Looks at everything again: after a backup, a first save, a loaded backup, or a change of notice. */
  refresh(): Promise<void>;
} {
  const card = el<HTMLElement>("backup-reminder");
  const title = el<HTMLElement>("backup-reminder-title");
  const body = el<HTMLElement>("backup-reminder-body");
  const go = el<HTMLButtonElement>("backup-reminder-go");
  const last = el<HTMLElement>("backup-last");
  const installCard = el<HTMLElement>("install-hint");

  async function refresh(): Promise<void> {
    const now = deps.now();
    const lastBackupAt = await readLastBackupAt(deps.repo);

    last.textContent = lastBackupLine(lastBackupAt, now);

    const state = backupState({
      hasRecords: await hasSavedRecords(deps.repo),
      lastBackupAt,
      now,
      staleAfterMs: clientConfig.backupReminder.staleAfterMs,
      copiedToServer: isCopiedToServer(await deps.syncStatus()),
    });

    // One notice at a time: the install hint comes first.
    if (state.kind === "none" || !installCard.hidden) {
      card.hidden = true;

      return;
    }

    const texts = backupReminderTexts(state);

    title.textContent = texts.title;
    body.textContent = texts.body;
    go.textContent = texts.action;
    card.hidden = false;
  }

  go.addEventListener("click", deps.goToSettings);

  // When the install hint goes away (the person chose "later"), this one may take its place.
  new MutationObserver(() => void refresh()).observe(installCard, {
    attributes: true,
    attributeFilter: ["hidden"],
  });

  return { refresh };
}
