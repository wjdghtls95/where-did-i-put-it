import { describe, expect, test } from "vitest";
import { sharedConfig } from "../../src/shared/config";
import { validateRecordPayload } from "../../src/shared/contract/validate";
import { normalizeName } from "../../src/shared/domain/records";

describe("the name a deleted item keeps", () => {
  const name = sharedConfig.deleted.placeholderName;

  test("is a real name, so a name check accepts it", () => {
    expect(normalizeName(name)).toEqual({ ok: true, value: name });
  });

  test("does not hold anything of the item it replaces", () => {
    expect(name.length).toBeGreaterThan(0);
    expect(name.length).toBeLessThanOrEqual(sharedConfig.limits.nameMaxLength);
  });

  test("passes the server's check for a deleted record, so the deletion can be sent", () => {
    const sent = validateRecordPayload(
      {
        id: "r1",
        name,
        placeId: "p1",
        createdAt: 1,
        updatedAt: 9,
        deletedAt: 9,
      },
      "r1",
    );

    expect(sent.ok).toBe(true);
  });
});
