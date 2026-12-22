import type { PhotoMeta } from "../shared/contract/api";
import { resolveUpsert } from "../shared/contract/validate";
import type { Place } from "../shared/domain/places";
import type { ItemRecord, Result } from "../shared/domain/records";
import type { Db, Row, SqlValue } from "./db";

export type StoreOutcome = "created" | "updated" | "already-had" | "stale";
export type StoreError = "MISSING_REFERENCE" | "PHOTO_CONFLICT";
type Stored = Result<StoreOutcome, StoreError>;

export type ChangeKind = "photo" | "place" | "record";
export type Change = {
  seq: number;
  kind: ChangeKind;
  id: string;
  updatedAt: number;
  deleted: boolean;
};

const ok = (value: StoreOutcome): Stored => ({ ok: true, value });
const nullable = (value: number | string | undefined): SqlValue =>
  value === undefined ? null : value;

function recordChange(
  db: Db,
  kind: ChangeKind,
  id: string,
  updatedAt: number,
  deleted: boolean,
): void {
  db.run(
    "insert into changes (kind, id, updated_at, deleted) values (?, ?, ?, ?)",
    [kind, id, updatedAt, deleted ? 1 : 0],
  );
}

function exists(db: Db, table: "photos" | "places", id: string): boolean {
  return (
    db.get(`select 1 as found from ${table} where id = ?`, [id]) !== undefined
  );
}

/** Photos never change: the same id with the same bytes is already had, other bytes is a conflict. */
export function putPhoto(db: Db, meta: PhotoMeta): Stored {
  return db.transaction(() => {
    const stored = db.get("select sha256 from photos where id = ?", [meta.id]);
    if (stored !== undefined) {
      return stored.sha256 === meta.sha256
        ? ok("already-had")
        : { ok: false, error: "PHOTO_CONFLICT" };
    }
    db.run(
      "insert into photos (id, mime, width, height, bytes, sha256, created_at) values (?, ?, ?, ?, ?, ?, ?)",
      [
        meta.id,
        meta.mime,
        meta.width,
        meta.height,
        meta.bytes,
        meta.sha256,
        meta.createdAt,
      ],
    );
    recordChange(db, "photo", meta.id, meta.createdAt, false);
    return ok("created");
  });
}

export function getPhoto(db: Db, id: string): PhotoMeta | undefined {
  const row = db.get("select * from photos where id = ?", [id]);
  return row === undefined
    ? undefined
    : {
        id: String(row.id),
        mime: String(row.mime),
        width: Number(row.width),
        height: Number(row.height),
        bytes: Number(row.bytes),
        sha256: String(row.sha256),
        createdAt: Number(row.created_at),
      };
}

/** The shared part of saving a place or a record: newer wins, same or older changes nothing. */
function upsert(
  db: Db,
  table: "places" | "records",
  kind: ChangeKind,
  item: { id: string; updatedAt: number; deletedAt?: number | undefined },
  write: (isNew: boolean) => void,
): Stored {
  const stored = db.get(`select updated_at from ${table} where id = ?`, [
    item.id,
  ]);
  const outcome = resolveUpsert(
    item.updatedAt,
    stored === undefined ? undefined : Number(stored.updated_at),
  );
  if (outcome !== "apply") {
    return ok(outcome);
  }
  write(stored === undefined);
  recordChange(db, kind, item.id, item.updatedAt, item.deletedAt !== undefined);
  return ok(stored === undefined ? "created" : "updated");
}

export function putPlace(db: Db, place: Place): Stored {
  return db.transaction(() => {
    if (place.photoId !== undefined && !exists(db, "photos", place.photoId)) {
      return { ok: false, error: "MISSING_REFERENCE" };
    }
    return upsert(db, "places", "place", place, () =>
      db.run(
        `insert into places (id, name, photo_id, created_at, updated_at, deleted_at)
         values (?, ?, ?, ?, ?, ?)
         on conflict(id) do update set name = excluded.name, photo_id = excluded.photo_id,
           updated_at = excluded.updated_at, deleted_at = excluded.deleted_at`,
        [
          place.id,
          place.name,
          nullable(place.photoId),
          place.createdAt,
          place.updatedAt,
          nullable(place.deletedAt),
        ],
      ),
    );
  });
}

export function getPlace(db: Db, id: string): Place | undefined {
  const row = db.get("select * from places where id = ?", [id]);
  if (row === undefined) {
    return undefined;
  }
  const place: Place = {
    id: String(row.id),
    name: String(row.name),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
  if (row.photo_id !== null) {
    place.photoId = String(row.photo_id);
  }
  if (row.deleted_at !== null) {
    place.deletedAt = Number(row.deleted_at);
  }
  return place;
}

export function putRecord(db: Db, record: ItemRecord): Stored {
  return db.transaction(() => {
    const placeMissing = !exists(db, "places", record.placeId);
    const photoMissing =
      record.itemPhotoId !== undefined &&
      !exists(db, "photos", record.itemPhotoId);
    if (placeMissing || photoMissing) {
      return { ok: false, error: "MISSING_REFERENCE" };
    }
    return upsert(db, "records", "record", record, () =>
      db.run(
        `insert into records (id, name, place_id, item_photo_id, created_at, updated_at, deleted_at)
         values (?, ?, ?, ?, ?, ?, ?)
         on conflict(id) do update set name = excluded.name, place_id = excluded.place_id,
           item_photo_id = excluded.item_photo_id, updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at`,
        [
          record.id,
          record.name,
          record.placeId,
          nullable(record.itemPhotoId),
          record.createdAt,
          record.updatedAt,
          nullable(record.deletedAt),
        ],
      ),
    );
  });
}

export function getRecord(db: Db, id: string): ItemRecord | undefined {
  const row = db.get("select * from records where id = ?", [id]);
  if (row === undefined) {
    return undefined;
  }
  const record: ItemRecord = {
    id: String(row.id),
    name: String(row.name),
    placeId: String(row.place_id),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
  if (row.item_photo_id !== null) {
    record.itemPhotoId = String(row.item_photo_id);
  }
  if (row.deleted_at !== null) {
    record.deletedAt = Number(row.deleted_at);
  }
  return record;
}

const toChange = (row: Row): Change => ({
  seq: Number(row.seq),
  kind: String(row.kind) as ChangeKind,
  id: String(row.id),
  updatedAt: Number(row.updated_at),
  deleted: row.deleted === 1,
});

/** What was stored after change number `since`, oldest first, at most `limit` of them. */
export function listChanges(db: Db, since: number, limit: number): Change[] {
  return db
    .all("select * from changes where seq > ? order by seq limit ?", [
      since,
      limit,
    ])
    .map(toChange);
}
