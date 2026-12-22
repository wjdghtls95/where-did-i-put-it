/**
 * Every text the screen shows lives here, so wording can change (or another language can be
 * added) in one place. A text that states a limit is built from the limit itself, so it cannot
 * go out of date.
 */
import {
  type NameRules,
  type PhotoRules,
  sharedConfig,
} from "../../shared/config";
import {
  type FileError,
  type ImageError,
  megabytes,
} from "../../shared/domain/photos";
import type { CameraError } from "../app/camera";
import type { PersistenceResult } from "../app/persistence";
import type { AddRecordError } from "../app/usecases";
import type { StorageErrorKind } from "../storage/errors";
import type { SyncStatus } from "../sync/status";

/** Fixed texts used by the screen logic. */
export const texts = {
  noItemsYet: "아직 저장한 물건이 없어요. 위에서 하나 넣어 보세요.",
  noItemFound: "찾는 물건이 없어요",
  noPlacesYet: "아직 저장한 장소가 없어요.",
  noPlaceFound: "찾는 장소가 없어요",
  placeIsEmpty: "아직 넣은 물건이 없어요",
  photoMissing: "사진 없음",
  placeMissing: "장소 없음",
  searchItem: "물건 이름으로 찾기",
  searchPlace: "장소 이름으로 찾기",
} as const;

export function savedMessage(itemName: string): string {
  return `저장했어요: ${itemName}`;
}

/** The text read out for a photo, naming what it shows. */
export function photoAlt(label: string): string {
  return `${label} 사진`;
}

/** Asks for a photo, only for a place that is not saved yet. */
export function placeNeedsPhotoHint(needsPhoto: boolean): string {
  return needsPhoto ? "처음 쓰는 장소예요. 장소 사진을 넣어 주세요." : "";
}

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

const SYNC_PREFIX = "내 컴퓨터로 보내기: ";
const MS_PER_SECOND = 1000;
const CLOCK_DIGITS = 2;

/** The time of day, such as 09:05, in the phone's own time zone. */
export function clockTime(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(CLOCK_DIGITS, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The one line about sending to the user's own computer. `clock` writes a time of day. */
export function syncStatusMessage(
  status: SyncStatus,
  clock: (ms: number) => string = clockTime,
): string {
  const waiting = `대기 ${status.pending}개`;
  let main: string;
  switch (status.state) {
    case "not-configured":
      main = `연결 안 됨 · ${waiting}`;
      break;
    case "syncing":
      main = `보내는 중… ${waiting}`;
      break;
    case "offline":
      main = `연결이 안 돼요 · ${waiting} (연결되면 자동으로 보내요)`;
      break;
    case "needs-pairing":
      main = `다시 연결해야 해요 · ${waiting}`;
      break;
    default:
      main =
        status.pending > 0
          ? waiting
          : status.lastSuccessAt === undefined
            ? "보낼 것이 없어요"
            : `모두 보냈어요 · 마지막 ${clock(status.lastSuccessAt)}`;
  }
  const refused = status.blocked > 0 ? ` · 거절된 것 ${status.blocked}개` : "";
  const travel =
    status.lastLatencyMs === undefined
      ? ""
      : ` · 전송 ${(status.lastLatencyMs / MS_PER_SECOND).toFixed(1)}초`;
  return `${SYNC_PREFIX}${main}${refused}${travel}`;
}
