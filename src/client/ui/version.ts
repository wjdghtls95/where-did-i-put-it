import type { AppVersion } from "../app/appVersion";
import { el } from "./dom";
import { versionTexts } from "./messages";

/**
 * Shows that this is a beta: a small badge by the title, and a line at the end of settings with
 * the version and a reminder to keep a backup. A build that did not say its version shows neither.
 */
export function setupVersion(version: AppVersion): void {
  const badge = el<HTMLElement>("beta-badge");
  const note = el<HTMLElement>("app-version");
  const texts = versionTexts(version);

  badge.textContent = texts.badge;
  badge.hidden = texts.badge === "";

  note.textContent = texts.note;
  note.hidden = texts.note === "";
}
