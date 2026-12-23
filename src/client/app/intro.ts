import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";

export type IntroInput = {
  /** True when at least one item is saved (and not deleted). */
  hasRecords: boolean;
  /** True when the person pressed the start button, or saved something, in an earlier visit. */
  seen: boolean;
};

/**
 * Whether to show the card that says what the app is. Only to someone who has saved nothing and
 * has not seen it. A person who already has items (they used the app before the card existed, or
 * loaded a backup) is never greeted as a newcomer.
 */
export function introVisible(input: IntroInput): boolean {
  return !input.hasRecords && !input.seen;
}

/** True when the card was seen before. */
export async function readIntroSeen(repo: Repository): Promise<boolean> {
  return typeof (await repo.getMeta(clientConfig.intro.seenKey)) === "number";
}

/** Remembers that the card was seen, so it does not come back. */
export async function markIntroSeen(
  repo: Repository,
  now: number,
): Promise<void> {
  await repo.putMeta(clientConfig.intro.seenKey, now);
}
