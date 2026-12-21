import { type NameRules, sharedConfig } from "../config";
import {
  type Deps,
  type NameError,
  normalizeName,
  type Result,
  squash,
} from "./records";

/** `photoId` is the photo of the place; places saved before photos existed have none. */
export type Place = {
  id: string;
  name: string;
  createdAt: number;
  photoId?: string;
};

/** A place name follows the same rules as an item name. */
export function createPlace(
  input: { name: string },
  deps: Deps,
  rules: NameRules = sharedConfig.limits,
): Result<Place, NameError> {
  const name = normalizeName(input.name, rules);
  if (!name.ok) {
    return { ok: false, error: name.error };
  }
  return {
    ok: true,
    value: { id: deps.newId(), name: name.value, createdAt: deps.now() },
  };
}

/** "서랍 2번" and "서랍2번" are the same place. */
export function samePlaceName(a: string, b: string): boolean {
  return squash(a) === squash(b);
}
