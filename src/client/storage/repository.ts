import type { Photo } from "../../shared/domain/photos";
import type { Place } from "../../shared/domain/places";
import type { ItemRecord } from "../../shared/domain/records";

export type Batch = { place?: Place; record: ItemRecord; photos?: Photo[] };

export interface Repository {
  /** Identifies the stored data, so the same data can be opened again. */
  readonly name: string;
  putRecord(record: ItemRecord): Promise<void>;
  putPlace(place: Place): Promise<void>;
  getRecord(id: string): Promise<ItemRecord | undefined>;
  getPlace(id: string): Promise<Place | undefined>;
  getPhoto(id: string): Promise<Photo | undefined>;
  listRecords(): Promise<ItemRecord[]>;
  listPlaces(): Promise<Place[]>;
  listPhotos(): Promise<Photo[]>;
  /** Saves a record, and the place and photos it needs, all or nothing. */
  saveBatch(batch: Batch): Promise<void>;
  close(): Promise<void>;
}
