import { describe, expect, test } from "vitest";
import { type Db, openDatabase } from "../../src/server/db";
import {
  getPhoto,
  getPlace,
  getRecord,
  listChanges,
  putPhoto,
  putPlace,
  putRecord,
} from "../../src/server/store";
import { sharedConfig } from "../../src/shared/config";

const photo = {
  id: "ph-1",
  mime: sharedConfig.sync.photoMime,
  width: 10,
  height: 10,
  bytes: 5,
  sha256: "a".repeat(sharedConfig.sync.sha256Length),
  createdAt: 100,
};
const place = { id: "p-1", name: "서랍", createdAt: 100, updatedAt: 100 };
const record = {
  id: "r-1",
  name: "여권",
  placeId: "p-1",
  createdAt: 200,
  updatedAt: 200,
};

const fresh = () => openDatabase(":memory:");

/** A database that fails on any statement containing `needle`. */
function failingOn(db: Db, needle: string): Db {
  return {
    ...db,
    run: (sql, params) => {
      if (sql.includes(needle)) {
        throw new Error("disk problem");
      }
      return db.run(sql, params);
    },
  };
}

describe("putPhoto", () => {
  test("stores new facts, and the same facts again are already had", () => {
    const db = fresh();
    expect(putPhoto(db, photo)).toEqual({ ok: true, value: "created" });
    expect(putPhoto(db, photo)).toEqual({ ok: true, value: "already-had" });
    expect(getPhoto(db, "ph-1")).toEqual(photo);
  });

  test("the same id with different bytes is a conflict and changes nothing", () => {
    const db = fresh();
    putPhoto(db, photo);
    const other = {
      ...photo,
      sha256: "b".repeat(sharedConfig.sync.sha256Length),
    };
    expect(putPhoto(db, other)).toEqual({ ok: false, error: "PHOTO_CONFLICT" });
    expect(getPhoto(db, "ph-1")).toEqual(photo);
  });

  test("an unknown photo is simply not there", () => {
    expect(getPhoto(fresh(), "nope")).toBeUndefined();
  });
});

describe("putPlace", () => {
  test("stores a place with its photo, then reports it as already had", () => {
    const db = fresh();
    putPhoto(db, photo);
    const withPhoto = { ...place, photoId: "ph-1" };
    expect(putPlace(db, withPhoto)).toEqual({ ok: true, value: "created" });
    expect(putPlace(db, withPhoto)).toEqual({ ok: true, value: "already-had" });
    expect(getPlace(db, "p-1")).toEqual(withPhoto);
  });

  test("a place whose photo has not arrived is refused", () => {
    const db = fresh();
    expect(putPlace(db, { ...place, photoId: "ph-1" })).toEqual({
      ok: false,
      error: "MISSING_REFERENCE",
    });
    expect(getPlace(db, "p-1")).toBeUndefined();
  });

  test("a newer version replaces it, an older one is stale and changes nothing", () => {
    const db = fresh();
    putPlace(db, place);
    expect(putPlace(db, { ...place, name: "책상", updatedAt: 150 })).toEqual({
      ok: true,
      value: "updated",
    });
    expect(putPlace(db, { ...place, name: "옛날", updatedAt: 120 })).toEqual({
      ok: true,
      value: "stale",
    });
    expect(getPlace(db, "p-1")?.name).toBe("책상");
  });

  test("the same update time with different content keeps what the server has", () => {
    const db = fresh();
    putPlace(db, place);
    expect(putPlace(db, { ...place, name: "다른 이름" })).toEqual({
      ok: true,
      value: "already-had",
    });
    expect(getPlace(db, "p-1")?.name).toBe("서랍");
  });

  test("a deletion mark arrives like any update and is kept", () => {
    const db = fresh();
    putPlace(db, place);
    putPlace(db, { ...place, updatedAt: 300, deletedAt: 300 });
    expect(getPlace(db, "p-1")?.deletedAt).toBe(300);
  });
});

describe("putRecord", () => {
  const setup = () => {
    const db = fresh();
    putPhoto(db, photo);
    putPlace(db, place);
    return db;
  };

  test("stores a record that points at a place and a photo", () => {
    const db = setup();
    const full = { ...record, itemPhotoId: "ph-1" };
    expect(putRecord(db, full)).toEqual({ ok: true, value: "created" });
    expect(getRecord(db, "r-1")).toEqual(full);
  });

  test("refuses a record whose place or photo has not arrived", () => {
    const db = setup();
    expect(putRecord(db, { ...record, placeId: "missing" })).toEqual({
      ok: false,
      error: "MISSING_REFERENCE",
    });
    expect(putRecord(db, { ...record, itemPhotoId: "missing" })).toEqual({
      ok: false,
      error: "MISSING_REFERENCE",
    });
    expect(getRecord(db, "r-1")).toBeUndefined();
  });

  test("a live record may point at a deleted place, as on the phone", () => {
    const db = setup();
    putPlace(db, { ...place, updatedAt: 300, deletedAt: 300 });
    expect(putRecord(db, record).ok).toBe(true);
  });

  test("the same name twice is two records, as the phone allows", () => {
    const db = setup();
    putRecord(db, record);
    expect(putRecord(db, { ...record, id: "r-2" })).toEqual({
      ok: true,
      value: "created",
    });
  });

  test("a record cannot take the id of a place; they are separate tables", () => {
    const db = setup();
    expect(putRecord(db, { ...record, id: "p-1" }).ok).toBe(true);
  });
});

describe("listChanges", () => {
  test("lists what was stored, in order, and skips what was already had or stale", () => {
    const db = fresh();
    putPhoto(db, photo);
    putPlace(db, place);
    putPlace(db, place);
    putRecord(db, record);
    putRecord(db, { ...record, updatedAt: 100 });
    putRecord(db, { ...record, name: "새 이름", updatedAt: 250 });
    const changes = listChanges(db, 0, 100);
    expect(changes.map((c) => [c.kind, c.id])).toEqual([
      ["photo", "ph-1"],
      ["place", "p-1"],
      ["record", "r-1"],
      ["record", "r-1"],
    ]);
    expect(changes.map((c) => c.seq)).toEqual(
      [...changes.map((c) => c.seq)].sort((a, b) => a - b),
    );
  });

  test("returns only what came after the given number, and no more than the limit", () => {
    const db = fresh();
    putPhoto(db, photo);
    putPlace(db, place);
    putRecord(db, record);
    const all = listChanges(db, 0, 100);
    const [first, second] = all;
    expect(listChanges(db, first?.seq ?? 0, 100).map((c) => c.id)).toEqual([
      "p-1",
      "r-1",
    ]);
    expect(listChanges(db, 0, 1)).toHaveLength(1);
    expect(listChanges(db, second?.seq ?? 0, 0)).toEqual([]);
  });

  test("a deletion shows up as a change so another device can learn about it", () => {
    const db = fresh();
    putPlace(db, place);
    putPlace(db, { ...place, updatedAt: 300, deletedAt: 300 });
    expect(listChanges(db, 0, 10).at(-1)).toMatchObject({
      kind: "place",
      id: "p-1",
      deleted: true,
    });
  });
});

describe("a failure in the middle", () => {
  test("if the change cannot be written, the item is not saved either", () => {
    const db = fresh();
    const broken = failingOn(db, "insert into changes");
    expect(() => putPlace(broken, place)).toThrow("disk problem");
    expect(getPlace(db, "p-1")).toBeUndefined();
    expect(listChanges(db, 0, 10)).toEqual([]);
  });
});
