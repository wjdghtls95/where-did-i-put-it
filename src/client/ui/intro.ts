import { hasSavedRecords } from "../app/installHint";
import { introVisible, markIntroSeen, readIntroSeen } from "../app/intro";
import type { Repository } from "../storage/repository";
import { el } from "./dom";
import { introTexts } from "./messages";

/**
 * The card at the top of the find screen that says, in three short lines, what the app is. It is
 * shown to someone who has saved nothing and has not seen it; it goes when the person presses
 * start, saves a first item, or loads a backup, and then it does not come back.
 */
export function setupIntro(
  repo: Repository,
  now: () => number,
): {
  /** Looks again, for when the first item is saved or a backup is loaded. */
  refresh(): Promise<void>;
} {
  const card = el<HTMLElement>("intro-card");
  const title = el<HTMLElement>("intro-title");
  const steps = el<HTMLOListElement>("intro-steps");
  const start = el<HTMLButtonElement>("intro-start");
  const texts = introTexts();

  title.textContent = texts.title;
  start.textContent = texts.action;

  for (const step of texts.steps) {
    const item = document.createElement("li");

    item.textContent = step;
    steps.append(item);
  }

  async function refresh(): Promise<void> {
    const hasRecords = await hasSavedRecords(repo);
    const seen = await readIntroSeen(repo);

    // Having items counts as having seen it: the card must not come back if they are deleted later.
    if (hasRecords && !seen) {
      await markIntroSeen(repo, now());
    }

    card.hidden = !introVisible({ hasRecords, seen });
  }

  start.addEventListener("click", async () => {
    card.hidden = true;
    await markIntroSeen(repo, now());
  });

  return { refresh };
}
