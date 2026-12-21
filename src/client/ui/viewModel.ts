import {
  type NameRules,
  type PhotoRules,
  sharedConfig,
} from "../../shared/config";
import {
  type FileError,
  type ImageError,
  megabytes,
  type Photo,
} from "../../shared/domain/photos";
import type { PlaceFound } from "../../shared/domain/placeSearch";
import type { CameraError } from "../app/camera";
import type { PersistenceResult } from "../app/persistence";
import type { AddRecordError, Found } from "../app/usecases";
import type { StorageErrorKind } from "../storage/errors";

export type ResultItem = {
  id: string;
  title: string;
  placeLabel: string;
  placePhotoId?: string;
  itemPhotoId?: string;
};
export type ResultsView =
  | { kind: "empty-store"; message: string }
  | { kind: "no-match"; message: string }
  | { kind: "list"; items: ResultItem[] };

/**
 * The save button is only usable when both fields have something besides spaces,
 * and, for a place that is not saved yet, when its photo has been taken.
 */
export function canSave(
  name: string,
  placeName: string,
  photo: { needsPlacePhoto: boolean; hasPlacePhoto: boolean } = {
    needsPlacePhoto: false,
    hasPlacePhoto: false,
  },
): boolean {
  if (name.trim() === "" || placeName.trim() === "") {
    return false;
  }
  return !photo.needsPlacePhoto || photo.hasPlacePhoto;
}

/** The messages that tell a limit are built from the limit itself, so they cannot go out of date. */
export function errorMessage(
  error: AddRecordError,
  rules: NameRules = sharedConfig.limits,
): string {
  const messages: Record<AddRecordError, string> = {
    EMPTY: "물건 이름을 적어 주세요.",
    TOO_LONG: `물건 이름은 ${rules.nameMaxLength}자까지 적을 수 있어요.`,
    PLACE_REQUIRED: "둔 장소를 적어 주세요.",
    PLACE_NAME_TOO_LONG: `장소 이름은 ${rules.nameMaxLength}자까지 적을 수 있어요.`,
    PLACE_PHOTO_REQUIRED: "새 장소는 사진이 필요해요. 장소 사진을 넣어 주세요.",
  };
  return messages[error];
}

const STORAGE_MESSAGES: Record<StorageErrorKind, string> = {
  QUOTA: "저장 공간이 가득 찼어요. 안 쓰는 기록을 정리해 주세요.",
  UNAVAILABLE:
    "이 브라우저에서는 저장할 수 없어요. 비공개 모드라면 끄고, 홈 화면에 추가한 앱으로 열어 주세요.",
  UNKNOWN: "저장하지 못했어요. 잠시 뒤에 다시 해 주세요.",
};

export function storageMessage(kind: StorageErrorKind): string {
  return STORAGE_MESSAGES[kind];
}

const CAMERA_MESSAGES: Record<CameraError, string> = {
  NOT_ALLOWED:
    "카메라 권한이 필요해요. 설정에서 이 앱의 카메라를 허용해 주세요.",
  NOT_FOUND: "카메라를 찾을 수 없어요.",
  UNKNOWN: "카메라를 켜지 못했어요. 잠시 뒤에 다시 해 주세요.",
};

export function cameraMessage(error: CameraError): string {
  return CAMERA_MESSAGES[error];
}

export function fileErrorMessage(
  error: FileError,
  rules: Pick<PhotoRules, "maxFileBytes"> = sharedConfig.photo,
): string {
  const messages: Record<FileError, string> = {
    NOT_IMAGE: "사진 파일이 아니에요. 사진을 골라 주세요.",
    EMPTY: "비어 있는 파일이에요.",
    TOO_BIG: `사진이 너무 커요. ${megabytes(rules.maxFileBytes)}MB 이하로 골라 주세요.`,
  };
  return messages[error];
}

export function imageErrorMessage(
  error: ImageError,
  rules: Pick<PhotoRules, "maxFileBytes"> = sharedConfig.photo,
): string {
  return error === "READ_FAILED"
    ? "사진을 읽지 못했어요. 다른 사진으로 해 보세요."
    : fileErrorMessage(error, rules);
}

const PERSISTENCE_MESSAGES: Record<PersistenceResult, string> = {
  granted: "이 기기에 오래 보관하도록 허락받았어요.",
  denied:
    "브라우저가 오래 보관을 허락하지 않았어요. 가끔 내보내기로 백업해 두세요.",
  unsupported:
    "이 브라우저는 오래 보관 설정을 지원하지 않아요. 가끔 내보내기로 백업해 두세요.",
};

export function persistenceMessage(result: PersistenceResult): string {
  return PERSISTENCE_MESSAGES[result];
}

export type PhotoState =
  | { kind: "none" }
  | { kind: "missing"; message: string }
  | { kind: "ready" };

/** A record can point at a photo that cannot be found; the screen then says so instead of failing. */
export function photoState(
  photoId: string | undefined,
  photo: Photo | undefined,
): PhotoState {
  if (photoId === undefined) {
    return { kind: "none" };
  }
  return photo ? { kind: "ready" } : { kind: "missing", message: "사진 없음" };
}

export type SearchMode = "item" | "place";

export function searchPlaceholder(mode: SearchMode): string {
  return mode === "item" ? "물건 이름으로 찾기" : "장소 이름으로 찾기";
}

export type PlaceResultItem = {
  id: string;
  name: string;
  photoId?: string;
  itemTitles: string[];
  /** Shown when nothing has been put in the place yet. */
  note?: string;
};
export type PlaceResultsView =
  | { kind: "empty-store"; message: string }
  | { kind: "no-match"; message: string }
  | { kind: "list"; items: PlaceResultItem[] };

/** What the results area shows when searching by place. `totalPlaces` tells "none saved" from "none matched". */
export function placeResultsView(
  found: PlaceFound[],
  totalPlaces: number,
): PlaceResultsView {
  if (found.length === 0) {
    return totalPlaces === 0
      ? { kind: "empty-store", message: "아직 저장한 장소가 없어요." }
      : { kind: "no-match", message: "찾는 장소가 없어요" };
  }
  return {
    kind: "list",
    items: found.map(({ place, records }) => ({
      id: place.id,
      name: place.name,
      ...(place.photoId !== undefined && { photoId: place.photoId }),
      itemTitles: records.map((r) => r.name),
      ...(records.length === 0 && { note: "아직 넣은 물건이 없어요" }),
    })),
  };
}

/**
 * What the results area should show.
 * `totalCount` is how many records exist in all, so "nothing stored yet" and "nothing matched" can be told apart.
 */
export function resultsView(found: Found[], totalCount: number): ResultsView {
  if (found.length === 0) {
    return totalCount === 0
      ? {
          kind: "empty-store",
          message: "아직 저장한 물건이 없어요. 위에서 하나 넣어 보세요.",
        }
      : { kind: "no-match", message: "찾는 물건이 없어요" };
  }
  return {
    kind: "list",
    items: found.map((f) => ({
      id: f.record.id,
      title: f.record.name,
      placeLabel: f.place?.name ?? "장소 없음",
      ...(f.place?.photoId !== undefined && { placePhotoId: f.place.photoId }),
      ...(f.record.itemPhotoId !== undefined && {
        itemPhotoId: f.record.itemPhotoId,
      }),
    })),
  };
}
