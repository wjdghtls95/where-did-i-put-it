import { type NameRules, sharedConfig } from "../config";

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type NameError = "EMPTY" | "TOO_LONG";
export type CreateRecordError = NameError | "PLACE_REQUIRED";

export type ItemRecord = {
  id: string;
  name: string;
  placeId: string;
  itemPhotoId?: string;
  createdAt: number;
};

export type CreateRecordInput = {
  name: string;
  placeId: string;
  itemPhotoId?: string;
};

/** Things the domain cannot decide on its own, so callers (and tests) provide them. */
export type Deps = {
  newId: () => string;
  now: () => number;
};

/** Trims the ends and collapses runs of whitespace into one space. Case and characters are kept. */
export function normalizeName(
  raw: string,
  rules: NameRules = sharedConfig.limits,
): Result<string, NameError> {
  const value = raw.replace(/\s+/g, " ").trim();
  if (value === "") {
    return { ok: false, error: "EMPTY" };
  }
  // Array.from counts an emoji as one character instead of two UTF-16 units.
  if (Array.from(value).length > rules.nameMaxLength) {
    return { ok: false, error: "TOO_LONG" };
  }
  return { ok: true, value };
}

/** Names may repeat: every record gets its own id. */
export function createRecord(
  input: CreateRecordInput,
  deps: Deps,
  rules: NameRules = sharedConfig.limits,
): Result<ItemRecord, CreateRecordError> {
  const name = normalizeName(input.name, rules);
  if (!name.ok) {
    return { ok: false, error: name.error };
  }
  if (input.placeId.trim() === "") {
    return { ok: false, error: "PLACE_REQUIRED" };
  }
  const record: ItemRecord = {
    id: deps.newId(),
    name: name.value,
    placeId: input.placeId,
    createdAt: deps.now(),
  };
  if (input.itemPhotoId !== undefined) {
    record.itemPhotoId = input.itemPhotoId;
  }
  return { ok: true, value: record };
}

/** Lower-cases and removes all whitespace, so names compare by what they say, not how they are spaced. */
export function squash(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

/**
 * Partial match, ignoring case and whitespace. An empty query returns everything.
 * Always newest first. Does not modify the given list.
 */
export function searchRecords(
  records: readonly ItemRecord[],
  query: string,
): ItemRecord[] {
  const wanted = squash(query);
  // includes("") is always true, so an empty query keeps every record.
  const matches = records.filter((r) => squash(r.name).includes(wanted));
  return matches.sort((a, b) => b.createdAt - a.createdAt);
}
