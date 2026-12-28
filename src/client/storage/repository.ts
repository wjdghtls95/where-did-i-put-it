import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";
import type { OutboxChange, OutboxEntry } from "./outbox";

/** What to save together. Any part may be left out, for example a place and its new photo alone. */
export type Batch = {
  place?: Place;
  record?: ItemRecord;
  photos?: Photo[];
  /** Photos to remove, and their waiting sends. Ids that are not stored are ignored. */
  removePhotoIds?: string[];
};

export interface Repository {
  /** Identifies the stored data, so the same data can be opened again. */
  readonly name: string;
  /** Saves the record and queues it to be sent, in one step. */
  putRecord(record: ItemRecord): Promise<void>;
  /** Saves the place and queues it to be sent, in one step. */
  putPlace(place: Place): Promise<void>;
  getRecord(id: string): Promise<ItemRecord | undefined>;
  getPlace(id: string): Promise<Place | undefined>;
  getPhoto(id: string): Promise<Photo | undefined>;
  listRecords(): Promise<ItemRecord[]>;
  listPlaces(): Promise<Place[]>;
  listPhotos(): Promise<Photo[]>;
  /**
   * Saves a record, a place and photos (any of them), and removes photos, all or nothing. Each
   * saved item is queued to be sent in the same step, so nothing can be saved without also being
   * queued; a removed photo's waiting send goes with it.
   */
  saveBatch(batch: Batch): Promise<void>;
  /** Everything waiting to be sent, in no particular order. */
  listOutbox(): Promise<OutboxEntry[]>;
  /** Removes an entry, but only the one of this version: a newer one queued meanwhile stays. */
  removeOutbox(key: string, version: number): Promise<boolean>;
  /** Changes an entry, but only the one of this version. False when there is no such entry. */
  markOutbox(
    key: string,
    version: number,
    change: OutboxChange,
  ): Promise<boolean>;
  /** Small values the sender keeps, such as when it last succeeded. */
  getMeta(key: string): Promise<number | string | undefined>;
  putMeta(key: string, value: number | string): Promise<void>;
  close(): Promise<void>;
}
