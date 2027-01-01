import type { PhotoInput } from "../../shared/domain/photos";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";
import type { App } from "./usecases";

/** A space named in the first-run guide, with the picture taken of it. */
export type SpaceDraft = { name: string; photo: PhotoInput };

/**
 * True on a device that has never been used: the guide was not finished or skipped, and nothing at
 * all is saved. Someone who already keeps things here is never walked through the start again.
 */
export async function shouldOnboard(repo: Repository): Promise<boolean> {
  if ((await repo.getMeta(clientConfig.onboarding.doneKey)) !== undefined) {
    return false;
  }
  const [places, records] = await Promise.all([
    repo.listPlaces(),
    repo.listRecords(),
  ]);

  return places.length === 0 && records.length === 0;
}

export async function markOnboarded(repo: Repository): Promise<void> {
  await repo.putMeta(clientConfig.onboarding.doneKey, "done");
}

/** Saves the spaces one by one and says how many were saved. */
export async function savePlaces(
  app: App,
  drafts: readonly SpaceDraft[],
): Promise<number> {
  let saved = 0;
  for (const draft of drafts) {
    if ((await app.addPlace(draft.name, draft.photo)).ok) {
      saved += 1;
    }
  }

  return saved;
}
