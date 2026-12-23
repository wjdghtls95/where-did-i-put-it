import { describe, expect, test } from "vitest";
import {
  introVisible,
  markIntroSeen,
  readIntroSeen,
} from "../../../src/client/app/intro";
import { clientConfig } from "../../../src/client/config";
import { createMemoryRepository } from "../../../src/client/storage/memory";

describe("introVisible", () => {
  test("is shown to someone who has saved nothing and has not seen it", () => {
    expect(introVisible({ hasRecords: false, seen: false })).toBe(true);
  });

  test("is not shown once the person pressed the start button", () => {
    expect(introVisible({ hasRecords: false, seen: true })).toBe(false);
  });

  test("is never shown to someone who already has saved items, even if they never pressed anything", () => {
    // A person who used the app before this card existed must not be greeted as a newcomer.
    expect(introVisible({ hasRecords: true, seen: false })).toBe(false);
    expect(introVisible({ hasRecords: true, seen: true })).toBe(false);
  });
});

describe("remembering that the intro was seen", () => {
  test("nothing is remembered at first", async () => {
    expect(await readIntroSeen(createMemoryRepository())).toBe(false);
  });

  test("marking it seen is remembered", async () => {
    const repo = createMemoryRepository();

    await markIntroSeen(repo, 123);

    expect(await readIntroSeen(repo)).toBe(true);
  });

  test("a stored value that is not a time counts as not seen", async () => {
    const repo = createMemoryRepository();
    await repo.putMeta(clientConfig.intro.seenKey, "yes");

    expect(await readIntroSeen(repo)).toBe(false);
  });

  test("marking it seen twice is harmless", async () => {
    const repo = createMemoryRepository();

    await markIntroSeen(repo, 1);
    await markIntroSeen(repo, 2);

    expect(await readIntroSeen(repo)).toBe(true);
  });
});
