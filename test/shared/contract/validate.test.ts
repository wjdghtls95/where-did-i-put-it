import { describe, expect, test } from "vitest";
import { sharedConfig } from "../../../src/shared/config";
import {
  type ContractError,
  ERROR_STATUS,
  statusOf,
} from "../../../src/shared/contract/api";
import {
  resolveUpsert,
  validateId,
  validatePhotoMeta,
  validatePlacePayload,
  validateRecordPayload,
} from "../../../src/shared/contract/validate";
import { createPlace } from "../../../src/shared/domain/places";
import { createRecord, type Deps } from "../../../src/shared/domain/records";

const { limits, photo, sync } = sharedConfig;
const deps: Deps = { newId: () => "r-1", now: () => 500 };

const goodRecord = {
  id: "r-1",
  name: "지갑",
  placeId: "p-1",
  createdAt: 500,
  updatedAt: 500,
};
const goodPlace = { id: "p-1", name: "서랍", createdAt: 400, updatedAt: 400 };
const goodPhoto = {
  id: "ph-1",
  mime: sync.photoMime,
  width: photo.maxSide,
  height: 1,
  bytes: sync.maxPhotoBytes,
  sha256: "a".repeat(sync.sha256Length),
  createdAt: 300,
};

describe("validateId", () => {
  test("accepts the longest allowed id and rejects one character more", () => {
    expect(validateId("a".repeat(sync.idMaxLength)).ok).toBe(true);
    expect(validateId("a".repeat(sync.idMaxLength + 1))).toEqual({
      ok: false,
      error: "INVALID_ID",
    });
  });

  test("rejects an empty id and characters that could climb out of a folder", () => {
    for (const bad of ["", "../x", "a/b", "a b", "a.b", "a\\b", "한글"]) {
      expect(validateId(bad)).toEqual({ ok: false, error: "INVALID_ID" });
    }
  });

  test("rejects a value that is not a string", () => {
    expect(validateId(5)).toEqual({ ok: false, error: "INVALID_ID" });
    expect(validateId(undefined)).toEqual({ ok: false, error: "INVALID_ID" });
  });
});

describe("validateRecordPayload", () => {
  test("accepts a normal record", () => {
    expect(validateRecordPayload(goodRecord, "r-1")).toEqual({
      ok: true,
      value: goodRecord,
    });
  });

  test("keeps the item photo and the deletion mark so a deletion can travel", () => {
    const sent = { ...goodRecord, itemPhotoId: "ph-1", deletedAt: 600 };
    expect(validateRecordPayload(sent, "r-1")).toEqual({
      ok: true,
      value: sent,
    });
  });

  test("rejects an empty name and a name one character too long, accepts the longest", () => {
    expect(validateRecordPayload({ ...goodRecord, name: "  " }, "r-1")).toEqual(
      { ok: false, error: "NAME_EMPTY" },
    );
    const longest = "가".repeat(limits.nameMaxLength);
    expect(
      validateRecordPayload({ ...goodRecord, name: longest }, "r-1").ok,
    ).toBe(true);
    expect(
      validateRecordPayload({ ...goodRecord, name: `${longest}가` }, "r-1"),
    ).toEqual({ ok: false, error: "NAME_TOO_LONG" });
  });

  test("uses the cleaned-up name, as the phone would have", () => {
    const result = validateRecordPayload(
      { ...goodRecord, name: "  빨간   지갑 " },
      "r-1",
    );
    expect(result).toMatchObject({ ok: true, value: { name: "빨간 지갑" } });
  });

  test("rejects a body that is not an object", () => {
    for (const bad of [null, undefined, "x", 5, [goodRecord]]) {
      expect(validateRecordPayload(bad, "r-1")).toEqual({
        ok: false,
        error: "INVALID_BODY",
      });
    }
  });

  test("rejects a missing or wrongly typed required field", () => {
    for (const key of ["name", "placeId", "createdAt", "updatedAt"]) {
      const missing: Record<string, unknown> = { ...goodRecord };
      delete missing[key];
      expect(validateRecordPayload(missing, "r-1").ok).toBe(false);
    }
    expect(validateRecordPayload({ ...goodRecord, placeId: 7 }, "r-1").ok).toBe(
      false,
    );
    expect(
      validateRecordPayload({ ...goodRecord, updatedAt: "500" }, "r-1").ok,
    ).toBe(false);
  });

  test("rejects a body whose id differs from the id in the address", () => {
    expect(validateRecordPayload(goodRecord, "other")).toEqual({
      ok: false,
      error: "ID_MISMATCH",
    });
  });

  test("rejects times that are not whole non-negative numbers, or that run backwards", () => {
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        validateRecordPayload({ ...goodRecord, createdAt: bad }, "r-1"),
      ).toEqual({ ok: false, error: "INVALID_TIME" });
    }
    expect(
      validateRecordPayload({ ...goodRecord, updatedAt: 499 }, "r-1"),
    ).toEqual({ ok: false, error: "INVALID_TIME" });
  });

  test("accepts time zero, the earliest possible", () => {
    expect(
      validateRecordPayload(
        { ...goodRecord, createdAt: 0, updatedAt: 0 },
        "r-1",
      ).ok,
    ).toBe(true);
  });

  test("rejects an invalid placeId or item photo id", () => {
    expect(
      validateRecordPayload({ ...goodRecord, placeId: "../x" }, "r-1"),
    ).toEqual({ ok: false, error: "INVALID_ID" });
    expect(
      validateRecordPayload({ ...goodRecord, itemPhotoId: "a b" }, "r-1"),
    ).toEqual({ ok: false, error: "INVALID_ID" });
  });

  test("ignores fields it does not know and does not pass them on (decision 014, tracked)", () => {
    const result = validateRecordPayload(
      { ...goodRecord, futureField: "x", __proto__: { evil: 1 } },
      "r-1",
    );
    expect(result).toEqual({ ok: true, value: goodRecord });
  });
});

describe("validatePlacePayload", () => {
  test("accepts a normal place, with or without a photo and a deletion mark", () => {
    expect(validatePlacePayload(goodPlace, "p-1")).toEqual({
      ok: true,
      value: goodPlace,
    });
    const full = { ...goodPlace, photoId: "ph-1", deletedAt: 450 };
    expect(validatePlacePayload(full, "p-1")).toEqual({
      ok: true,
      value: full,
    });
  });

  test("applies the same name, id and time rules as a record", () => {
    expect(validatePlacePayload({ ...goodPlace, name: "" }, "p-1")).toEqual({
      ok: false,
      error: "NAME_EMPTY",
    });
    expect(validatePlacePayload(goodPlace, "x")).toEqual({
      ok: false,
      error: "ID_MISMATCH",
    });
    expect(
      validatePlacePayload({ ...goodPlace, updatedAt: 399 }, "p-1"),
    ).toEqual({ ok: false, error: "INVALID_TIME" });
    expect(
      validatePlacePayload({ ...goodPlace, photoId: "a/b" }, "p-1"),
    ).toEqual({ ok: false, error: "INVALID_ID" });
  });
});

describe("validatePhotoMeta", () => {
  test("accepts the biggest allowed photo", () => {
    expect(validatePhotoMeta(goodPhoto, "ph-1")).toEqual({
      ok: true,
      value: goodPhoto,
    });
  });

  test("rejects one byte over the limit as too big, and an empty photo as invalid", () => {
    expect(
      validatePhotoMeta(
        { ...goodPhoto, bytes: sync.maxPhotoBytes + 1 },
        "ph-1",
      ),
    ).toEqual({ ok: false, error: "TOO_BIG" });
    expect(validatePhotoMeta({ ...goodPhoto, bytes: 0 }, "ph-1")).toEqual({
      ok: false,
      error: "INVALID_PHOTO",
    });
  });

  test("rejects a picture type other than the one the phone stores", () => {
    expect(
      validatePhotoMeta({ ...goodPhoto, mime: "image/png" }, "ph-1"),
    ).toEqual({ ok: false, error: "INVALID_PHOTO" });
  });

  test("accepts a photo whose height is exactly the longest side, rejects one more", () => {
    expect(
      validatePhotoMeta({ ...goodPhoto, height: photo.maxSide }, "ph-1").ok,
    ).toBe(true);
    expect(
      validatePhotoMeta({ ...goodPhoto, height: photo.maxSide + 1 }, "ph-1"),
    ).toEqual({ ok: false, error: "INVALID_PHOTO" });
  });

  test("rejects a size beyond the longest side the phone produces", () => {
    expect(
      validatePhotoMeta({ ...goodPhoto, width: photo.maxSide + 1 }, "ph-1"),
    ).toEqual({ ok: false, error: "INVALID_PHOTO" });
    expect(validatePhotoMeta({ ...goodPhoto, height: 0 }, "ph-1")).toEqual({
      ok: false,
      error: "INVALID_PHOTO",
    });
  });

  test("rejects a checksum that is not 64 lowercase hex digits", () => {
    for (const bad of [
      "a".repeat(63),
      "a".repeat(65),
      "A".repeat(64),
      "g".repeat(64),
      "",
    ]) {
      expect(validatePhotoMeta({ ...goodPhoto, sha256: bad }, "ph-1")).toEqual({
        ok: false,
        error: "INVALID_PHOTO",
      });
    }
  });

  test("rejects an id that differs from the address", () => {
    expect(validatePhotoMeta(goodPhoto, "other")).toEqual({
      ok: false,
      error: "ID_MISMATCH",
    });
  });
});

describe("resolveUpsert", () => {
  test("applies something the server has never seen", () => {
    expect(resolveUpsert(500, undefined)).toBe("apply");
  });

  test("a newer update wins, the same time is already had, an older one is stale", () => {
    expect(resolveUpsert(501, 500)).toBe("apply");
    expect(resolveUpsert(500, 500)).toBe("already-had");
    expect(resolveUpsert(499, 500)).toBe("stale");
  });
});

describe("error codes and statuses", () => {
  test("every error code has exactly one status, and it is one the contract names", () => {
    const codes = Object.keys(ERROR_STATUS) as ContractError[];
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) {
      expect(sync.statuses).toContain(statusOf(code));
    }
  });

  test("every error the validators can return has a status", () => {
    const seen = new Set<string>();
    const results = [
      validateId(""),
      validateRecordPayload(null, "r-1"),
      validateRecordPayload({ ...goodRecord, name: "" }, "r-1"),
      validateRecordPayload(
        { ...goodRecord, name: "가".repeat(limits.nameMaxLength + 1) },
        "r-1",
      ),
      validateRecordPayload(goodRecord, "x"),
      validateRecordPayload({ ...goodRecord, createdAt: -1 }, "r-1"),
      validatePhotoMeta(
        { ...goodPhoto, bytes: sync.maxPhotoBytes + 1 },
        "ph-1",
      ),
      validatePhotoMeta({ ...goodPhoto, bytes: 0 }, "ph-1"),
    ];
    for (const r of results) {
      if (!r.ok) {
        seen.add(r.error);
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(7);
    for (const code of seen) {
      expect(ERROR_STATUS).toHaveProperty(code);
    }
  });

  test("too big is 413, a missing token is 401, a missing reference is 409", () => {
    expect(statusOf("TOO_BIG")).toBe(413);
    expect(statusOf("UNAUTHORIZED")).toBe(401);
    expect(statusOf("MISSING_REFERENCE")).toBe(409);
  });
});

describe("what the phone really stores passes the check (round trip)", () => {
  test("a record and a place made by the domain, sent as JSON", () => {
    const place = createPlace(
      { name: "책상 서랍" },
      { ...deps, newId: () => "p-1" },
    );
    const record = createRecord(
      { name: "여권", placeId: "p-1", itemPhotoId: "ph-1" },
      deps,
    );
    if (!place.ok || !record.ok) {
      throw new Error("fixtures must be valid");
    }
    const sentPlace = JSON.parse(JSON.stringify(place.value));
    const sentRecord = JSON.parse(JSON.stringify(record.value));
    expect(validatePlacePayload(sentPlace, "p-1")).toEqual({
      ok: true,
      value: place.value,
    });
    expect(validateRecordPayload(sentRecord, "r-1")).toEqual({
      ok: true,
      value: record.value,
    });
  });
});
