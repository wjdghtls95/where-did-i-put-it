import { describe, expect, test } from "vitest";
import { encodeBase64 } from "../../../src/shared/backup/base64";
import { buildBackup } from "../../../src/shared/backup/build";
import { parseBackup } from "../../../src/shared/backup/parse";
import { sharedConfig } from "../../../src/shared/config";
import type { Photo } from "../../../src/shared/domain/photos";
import type { Place } from "../../../src/shared/domain/places";
import type { ItemRecord } from "../../../src/shared/domain/records";

const { backup: rules } = sharedConfig;

/** A real-looking JPEG start so the content check passes. */
const jpeg = (fill: number, size = 12): ArrayBuffer => {
  const bytes = new Uint8Array(size).fill(fill);
  bytes.set([0xff, 0xd8, 0xff], 0);

  return bytes.buffer;
};

const photo = (id: string, fill = 7): Photo => ({
  id,
  mime: sharedConfig.sync.photoMime,
  width: 640,
  height: 480,
  bytes: 12,
  data: jpeg(fill),
  createdAt: 50,
});

const place = (
  id: string,
  name: string,
  extra: Partial<Place> = {},
): Place => ({
  id,
  name,
  createdAt: 100,
  updatedAt: 100,
  ...extra,
});

const record = (
  id: string,
  name: string,
  placeId: string,
  extra: Partial<ItemRecord> = {},
): ItemRecord => ({
  id,
  name,
  placeId,
  createdAt: 200,
  updatedAt: 200,
  ...extra,
});

const state = () => ({
  places: [place("p-b", "금고", { photoId: "ph-1" }), place("p-a", "서랍")],
  records: [
    record("r-2", "가위", "p-a"),
    record("r-1", "여권", "p-b", { itemPhotoId: "ph-2" }),
  ],
  photos: [photo("ph-1", 1), photo("ph-2", 2), photo("ph-unused", 3)],
});

describe("buildBackup", () => {
  test("holds every place and record, with the format name, the version and the time it was made", () => {
    const made = buildBackup({ ...state(), includePhotos: true, now: 999 });

    expect(made.format).toBe(rules.format);
    expect(made.version).toBe(rules.version);
    expect(made.createdAt).toBe(999);
    expect(made.places).toHaveLength(2);
    expect(made.records).toHaveLength(2);
  });

  test("keeps deleted places and records, so a deletion travels with the backup", () => {
    const s = state();
    s.records.push(
      record("r-3", "지운 것", "p-a", { updatedAt: 300, deletedAt: 300 }),
    );

    const made = buildBackup({ ...s, includePhotos: true, now: 1 });

    expect(made.records.find((r) => r.id === "r-3")?.deletedAt).toBe(300);
  });

  test("with photos, carries only the photos that a place or a record still points at", () => {
    const made = buildBackup({ ...state(), includePhotos: true, now: 1 });

    expect(made.includesPhotos).toBe(true);
    expect(made.photos.map((p) => p.id).sort()).toEqual(["ph-1", "ph-2"]);
  });

  test("a photo is written as text that can be turned back into the same bytes", () => {
    const made = buildBackup({ ...state(), includePhotos: true, now: 1 });
    const text = JSON.stringify(made);

    expect(typeof made.photos[0]?.data).toBe("string");
    expect(text).toContain(made.photos[0]?.data ?? "?");
  });

  test("without photos, there are none in the file and no place or record points at one", () => {
    const made = buildBackup({ ...state(), includePhotos: false, now: 1 });

    expect(made.includesPhotos).toBe(false);
    expect(made.photos).toEqual([]);
    for (const p of made.places) {
      expect(p.photoId).toBeUndefined();
    }
    for (const r of made.records) {
      expect(r.itemPhotoId).toBeUndefined();
    }
  });

  test("the list order does not depend on the order things were saved in", () => {
    const forward = buildBackup({ ...state(), includePhotos: true, now: 1 });
    const s = state();
    const backward = buildBackup({
      places: [...s.places].reverse(),
      records: [...s.records].reverse(),
      photos: [...s.photos].reverse(),
      includePhotos: true,
      now: 1,
    });

    expect(JSON.stringify(backward)).toBe(JSON.stringify(forward));
  });

  test("does not change what it was given", () => {
    const s = state();
    const before = JSON.stringify(s.places) + JSON.stringify(s.records);

    buildBackup({ ...s, includePhotos: false, now: 1 });

    expect(JSON.stringify(s.places) + JSON.stringify(s.records)).toBe(before);
  });

  test("an empty store makes a valid, empty backup", () => {
    const made = buildBackup({
      places: [],
      records: [],
      photos: [],
      includePhotos: true,
      now: 1,
    });

    expect(made.places).toEqual([]);
    expect(made.records).toEqual([]);
    expect(made.photos).toEqual([]);
  });

  test("a photo that a place points at but that is not stored is simply left out", () => {
    const s = state();
    s.photos = [];

    const made = buildBackup({ ...s, includePhotos: true, now: 1 });

    expect(made.photos).toEqual([]);
    expect(made.places.find((p) => p.id === "p-b")?.photoId).toBe("ph-1");
  });
});

describe("parseBackup: what comes back", () => {
  const roundTrip = (includePhotos: boolean) => {
    const made = buildBackup({ ...state(), includePhotos, now: 999 });

    return parseBackup(JSON.stringify(made));
  };

  test("a backup read back holds the same places and records", () => {
    const result = roundTrip(true);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.places.map((p) => p.id).sort()).toEqual(["p-a", "p-b"]);
    expect(result.value.records.map((r) => r.id).sort()).toEqual([
      "r-1",
      "r-2",
    ]);
    expect(result.value.records.find((r) => r.id === "r-1")?.itemPhotoId).toBe(
      "ph-2",
    );
  });

  test("photos come back with exactly their bytes and details", () => {
    const result = roundTrip(true);

    if (!result.ok) {
      throw new Error("should be readable");
    }
    const first = result.value.photos.find((p) => p.id === "ph-1");
    expect(new Uint8Array(first?.data ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array(jpeg(1)),
    );
    expect(first).toMatchObject({
      mime: "image/jpeg",
      width: 640,
      height: 480,
      bytes: 12,
      createdAt: 50,
    });
  });

  test("a backup without photos reads back with none", () => {
    const result = roundTrip(false);

    expect(result.ok && result.value.photos).toEqual([]);
    expect(result.ok && result.value.includesPhotos).toBe(false);
  });

  test("the time the backup was made is kept", () => {
    const result = roundTrip(true);

    expect(result.ok && result.value.createdAt).toBe(999);
  });
});

describe("parseBackup: what it refuses", () => {
  const good = () =>
    JSON.parse(
      JSON.stringify(buildBackup({ ...state(), includePhotos: true, now: 1 })),
    );
  const parse = (value: unknown) => parseBackup(JSON.stringify(value));

  test("text that is not JSON", () => {
    for (const text of ["", "not json", "{", "undefined"]) {
      expect(parseBackup(text)).toEqual({
        ok: false,
        error: { code: "BACKUP_NOT_JSON" },
      });
    }
  });

  test("JSON that is not one of our backups", () => {
    for (const value of [
      null,
      5,
      "text",
      [],
      {},
      { format: "something else", version: 1 },
    ]) {
      expect(parse(value)).toEqual({
        ok: false,
        error: { code: "BACKUP_NOT_OURS" },
      });
    }
  });

  test("a backup made by a newer version of the app, with its own message", () => {
    const file = good();
    file.version = rules.version + 1;

    expect(parse(file)).toEqual({
      ok: false,
      error: { code: "BACKUP_TOO_NEW" },
    });
  });

  test("a version that is not a whole number from 1", () => {
    for (const version of [0, -1, 1.5, "1", null]) {
      const file = good();
      file.version = version;

      expect(parse(file).ok, JSON.stringify(version)).toBe(false);
    }
  });

  test("a time the file was made that is missing, negative or not a whole number", () => {
    for (const createdAt of [undefined, -1, 1.5, "1", null]) {
      const file = good();
      file.createdAt = createdAt;

      expect(parse(file), JSON.stringify(createdAt)).toEqual({
        ok: false,
        error: { code: "BACKUP_INVALID", where: "createdAt" },
      });
    }
  });

  test("a missing list, or a list that is not a list", () => {
    for (const key of ["places", "records", "photos"]) {
      const missing = good();
      delete missing[key];
      const wrong = good();
      wrong[key] = "nope";

      expect(parse(missing), key).toMatchObject({
        ok: false,
        error: { code: "BACKUP_INVALID" },
      });
      expect(parse(wrong), key).toMatchObject({
        ok: false,
        error: { code: "BACKUP_INVALID" },
      });
    }
  });

  test("a bad record says which one, so a person can find it", () => {
    const file = good();
    file.records[1].name = "   ";

    expect(parse(file)).toEqual({
      ok: false,
      error: { code: "BACKUP_INVALID", where: "records[1]" },
    });
  });

  test("a bad place says which one", () => {
    const file = good();
    file.places[0].updatedAt = -5;

    expect(parse(file)).toEqual({
      ok: false,
      error: { code: "BACKUP_INVALID", where: "places[0]" },
    });
  });

  test("a place or record that is not an object, or has an id that could climb out of a folder", () => {
    const notObject = good();
    notObject.records[0] = "x";
    const badId = good();
    badId.places[0].id = "../x";

    expect(parse(notObject).ok).toBe(false);
    expect(parse(badId).ok).toBe(false);
  });

  test("a photo that is not valid base64", () => {
    const file = good();
    file.photos[0].data = "!!!not base64!!!";

    expect(parse(file)).toEqual({
      ok: false,
      error: { code: "BACKUP_INVALID", where: "photos[0]" },
    });
  });

  test("a photo that is not a JPEG, though it says it is", () => {
    const file = good();
    file.photos[0].data = "aGVsbG8gd29ybGQ=";

    expect(parse(file)).toMatchObject({
      ok: false,
      error: { where: "photos[0]" },
    });
  });

  test("a photo of another picture type, a size past the limit, or no size at all", () => {
    for (const change of [
      (p: Record<string, unknown>) => {
        p.mime = "image/png";
      },
      (p: Record<string, unknown>) => {
        p.width = sharedConfig.photo.maxSide + 1;
      },
      (p: Record<string, unknown>) => {
        p.height = 0;
      },
      (p: Record<string, unknown>) => {
        p.height = sharedConfig.photo.maxSide + 1;
      },
      (p: Record<string, unknown>) => {
        p.width = 0;
      },
      (p: Record<string, unknown>) => {
        delete p.width;
      },
      (p: Record<string, unknown>) => {
        p.createdAt = -1;
      },
    ]) {
      const file = good();
      change(file.photos[0]);

      expect(parse(file).ok).toBe(false);
    }
  });

  /** A JPEG-looking photo of an exact size, written as backup text. */
  const photoOf = (size: number) => {
    const bytes = new Uint8Array(size).fill(9);
    bytes.set([0xff, 0xd8, 0xff], 0);

    return encodeBase64(bytes);
  };

  /**
   * Checks only whether a big photo was refused and why. The result itself is never handed to the
   * comparison: if the photo were wrongly accepted, printing five megabytes of it would crash the test run.
   */
  const refusalOf = (file: Record<string, unknown>) => {
    const result = parse(file);

    return result.ok ? "accepted" : JSON.stringify(result.error);
  };

  test("a photo of exactly the largest allowed size is accepted", () => {
    const file = good();
    file.photos[0].data = photoOf(sharedConfig.sync.maxPhotoBytes);

    expect(refusalOf(file)).toBe("accepted");
  });

  test("a photo one byte over what the server and the phone accept is refused", () => {
    const file = good();
    file.photos[0].data = photoOf(sharedConfig.sync.maxPhotoBytes + 1);

    expect(refusalOf(file)).toBe(
      JSON.stringify({ code: "BACKUP_INVALID", where: "photos[0]" }),
    );
  });

  test("a photo far over the limit is refused before it is even decoded", () => {
    const file = good();
    file.photos[0].data = photoOf(sharedConfig.sync.maxPhotoBytes * 2);

    expect(refusalOf(file)).toBe(
      JSON.stringify({ code: "BACKUP_INVALID", where: "photos[0]" }),
    );
  });

  test("a file that does not say whether it has photos", () => {
    for (const includesPhotos of [undefined, "yes", 1, null]) {
      const file = good();
      file.includesPhotos = includesPhotos;

      expect(parse(file), JSON.stringify(includesPhotos)).toEqual({
        ok: false,
        error: { code: "BACKUP_INVALID", where: "includesPhotos" },
      });
    }
  });

  test("a photo with a name that is not a safe id", () => {
    const file = good();
    file.photos[0].id = "a/b";

    expect(parse(file).ok).toBe(false);
  });

  test("a file that says it has no photos but carries some", () => {
    const file = good();
    file.includesPhotos = false;

    expect(parse(file)).toMatchObject({
      ok: false,
      error: { code: "BACKUP_INVALID" },
    });
  });
});

describe("parseBackup: odd but acceptable files", () => {
  const good = () =>
    JSON.parse(
      JSON.stringify(buildBackup({ ...state(), includePhotos: true, now: 1 })),
    );
  const parse = (value: unknown) => parseBackup(JSON.stringify(value));

  test("fields it does not know are ignored and not passed on", () => {
    const file = good();
    file.futureField = "x";
    file.records[0].futureField = "y";

    const result = parse(file);

    expect(result.ok).toBe(true);
    expect(JSON.stringify(result.ok && result.value)).not.toContain(
      "futureField",
    );
  });

  test("an id listed twice keeps the one updated last", () => {
    const file = good();
    file.records.push({
      ...file.records[0],
      name: "더 새로운",
      updatedAt: file.records[0].updatedAt + 10,
    });

    const result = parse(file);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const same = result.value.records.filter(
      (r) => r.id === file.records[0].id,
    );
    expect(same).toHaveLength(1);
    expect(same[0]?.name).toBe("더 새로운");
  });

  test("when two copies were updated at the same moment, the first one stays", () => {
    const file = good();
    file.records.push({ ...file.records[0], name: "나중에 적힌 같은 시각" });

    const result = parse(file);

    expect(
      result.ok &&
        result.value.records.find((r) => r.id === file.records[0].id)?.name,
    ).toBe(file.records[0].name);
  });

  test("a photo with no bytes at all is not a photo", () => {
    const file = good();
    file.photos[0].data = "";

    expect(parse(file)).toEqual({
      ok: false,
      error: { code: "BACKUP_INVALID", where: "photos[0]" },
    });
  });

  test("a file with a photo listed twice keeps one", () => {
    const file = good();
    file.photos.push({ ...file.photos[0] });

    const result = parse(file);

    expect(
      result.ok &&
        result.value.photos.filter((p) => p.id === file.photos[0].id),
    ).toHaveLength(1);
  });

  test("a name made only of text that looks like code or markup is just text", () => {
    const file = good();
    file.records[0].name = "<script>alert(1)</script>";

    const result = parse(file);

    expect(
      result.ok &&
        result.value.records.find((r) => r.id === file.records[0].id)?.name,
    ).toBe("<script>alert(1)</script>");
  });

  test("a key called __proto__ does not change what every object inherits", () => {
    const text = JSON.stringify(good()).replace(
      '"places"',
      '"__proto__":{"polluted":true},"places"',
    );

    const result = parseBackup(text);

    expect(result.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test("a big backup of a thousand places and five thousand records reads in a reasonable time", () => {
    const places = Array.from({ length: 1000 }, (_, i) =>
      place(`p-${i}`, `장소 ${i}`),
    );
    const records = Array.from({ length: 5000 }, (_, i) =>
      record(`r-${i}`, `물건 ${i}`, `p-${i % 1000}`),
    );
    const text = JSON.stringify(
      buildBackup({ places, records, photos: [], includePhotos: true, now: 1 }),
    );
    const started = Date.now();

    const result = parseBackup(text);

    expect(result.ok && result.value.records).toHaveLength(5000);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
