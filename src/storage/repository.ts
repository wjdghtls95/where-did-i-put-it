import type { Place } from "../domain/places";
import type { ItemRecord } from "../domain/records";

export interface Repository {
  /** Identifies the stored data, so the same data can be opened again. */
  readonly name: string;
  putRecord(record: ItemRecord): Promise<void>;
  putPlace(place: Place): Promise<void>;
  getRecord(id: string): Promise<ItemRecord | undefined>;
  getPlace(id: string): Promise<Place | undefined>;
  listRecords(): Promise<ItemRecord[]>;
  listPlaces(): Promise<Place[]>;
  /** Saves a record, and the place it needs if that place is new, all or nothing. */
  saveBatch(batch: { place?: Place; record: ItemRecord }): Promise<void>;
  close(): Promise<void>;
}
