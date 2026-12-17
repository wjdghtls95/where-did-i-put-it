import type { AddRecordError, Found } from "../app/usecases";
import { MAX_NAME_LENGTH } from "../domain/records";
import type { StorageErrorKind } from "../storage/errors";

export type ResultItem = { id: string; title: string; placeLabel: string };
export type ResultsView =
  | { kind: "empty-store"; message: string }
  | { kind: "no-match"; message: string }
  | { kind: "list"; items: ResultItem[] };

/** The save button is only usable when both fields have something besides spaces. */
export function canSave(name: string, placeName: string): boolean {
  return name.trim() !== "" && placeName.trim() !== "";
}

const ERROR_MESSAGES: Record<AddRecordError, string> = {
  EMPTY: "물건 이름을 적어 주세요.",
  TOO_LONG: `물건 이름은 ${MAX_NAME_LENGTH}자까지 적을 수 있어요.`,
  PLACE_REQUIRED: "둔 장소를 적어 주세요.",
  PLACE_NAME_TOO_LONG: `장소 이름은 ${MAX_NAME_LENGTH}자까지 적을 수 있어요.`,
};

export function errorMessage(error: AddRecordError): string {
  return ERROR_MESSAGES[error];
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
    })),
  };
}
