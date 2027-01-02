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
import type { Result } from "../../shared/domain/records";
import type { AppVersion } from "../app/appVersion";
import { type BackupState, daysSince } from "../app/backupReminder";
import type { ImportSummary } from "../app/backupRestore";
import type { CameraError } from "../app/camera";
import type { InstallHint } from "../app/installHint";
import type { PersistenceResult } from "../app/persistence";
import type { ShareResult } from "../app/shareApp";
import type { AddRecordError, MoveRecordError } from "../app/usecases";
import { clientConfig } from "../config";
import type { StorageErrorKind } from "../storage/errors";
import type { Connection } from "../sync/connection";
import type { PairError } from "../sync/pair";
import type { PairingLink, PairingLinkError } from "../sync/pairingLink";
import type { SyncStatus } from "../sync/status";
import type { ImportError } from "./backupFile";
import type { DeliveryResult } from "./shareBackup";

/** Fixed texts used by the screen logic. */
export const texts = {
  noItemFound: "찾는 것이 없어요",
  placeIsEmpty: "아직 넣은 물건이 없어요",
  photoMissing: "사진 없음",
  addPhoto: "사진 추가",
  placeMissing: "장소 없음",
  pairing: "연결하는 중…",
  paired: "연결했어요. 저장해 둔 것부터 보내요.",
  disconnected:
    "연결을 끊었어요. 보낼 것은 그대로 남아 있어요. 컴퓨터에서도 이 폰을 막으려면 revoke 명령을 쓰세요.",
  confirmDisconnect: "이 컴퓨터와의 연결을 끊을까요?",
  checkLinkThenConnect:
    "링크를 확인하고 아래 “연결”을 눌러 주세요. 내가 만든 링크일 때만 연결하세요.",
  backupMaking: "백업을 만드는 중…",
  backupLoading: "백업을 가져오는 중…",
  backupShareTitle: "제자리 백업",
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
  return needsPhoto
    ? "처음 쓰는 장소예요. 사진을 넣으면 나중에 찾기 쉬워요. 없어도 돼요."
    : "";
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
  };
  return messages[error];
}

const STORAGE_MESSAGES: Record<StorageErrorKind, string> = {
  QUOTA: "저장 공간이 가득 찼어요. 안 쓰는 기록을 정리해 주세요.",
  UNAVAILABLE:
    "이 브라우저에서는 저장할 수 없어요. 비공개 모드라면 끄고, 홈 화면에 추가한 앱으로 열어 주세요.",
  UNKNOWN: "저장하지 못했어요. 잠시 뒤에 다시 해 주세요.",
};

/** Inside the installed app there is no browser to speak of, so these replace the ones above. */
const APP_STORAGE_MESSAGES: Partial<Record<StorageErrorKind, string>> = {
  UNAVAILABLE: "저장할 수 없어요. 앱을 완전히 끄고 다시 열어 주세요.",
};

export function storageMessage(kind: StorageErrorKind): string {
  return STORAGE_MESSAGES[kind];
}

/** The same, inside the installed app. */
export function appStorageMessage(kind: StorageErrorKind): string {
  return APP_STORAGE_MESSAGES[kind] ?? storageMessage(kind);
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
    "브라우저가 오래 보관을 허락하지 않아서 기록이 지워질 수 있어요. 홈 화면에 추가해서 쓰고, 백업해 두세요.",
  unsupported:
    "이 브라우저는 오래 보관 설정을 지원하지 않아요. 한동안 쓰지 않으면 기록이 지워질 수 있어요. 백업해 두세요.",
};

const APP_KEPT =
  "기록은 이 앱 안에 저장돼요. 앱을 지우면 함께 지워지니 백업해 두세요.";

export function persistenceMessage(result: PersistenceResult): string {
  return PERSISTENCE_MESSAGES[result];
}

/** Inside the installed app the records are kept by the app, whatever the browser engine answers. */
export function appPersistenceMessage(): string {
  return APP_KEPT;
}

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
  return `${main}${refused}${travel}`;
}

/** Why a backup file could not be brought back, in words that say what to do. */
export function backupErrorMessage(error: ImportError): string {
  switch (error.code) {
    case "BACKUP_NOT_JSON":
      return "백업 파일이 아니에요. 이 앱에서 만든 백업 파일을 골라 주세요.";
    case "BACKUP_NOT_OURS":
      return "이 앱의 백업 파일이 아니에요.";
    case "BACKUP_TOO_NEW":
      return "더 새로운 버전의 앱에서 만든 파일이에요. 앱을 새로 고친 뒤 다시 해 주세요.";
    case "BACKUP_INVALID":
      return error.where === undefined
        ? "백업 파일이 망가졌어요. 아무것도 가져오지 않았어요."
        : `백업 파일의 ${error.where} 부분이 올바르지 않아요. 아무것도 가져오지 않았어요.`;
    case "FILE_TOO_BIG":
      return "파일이 너무 커요. 사진을 빼고 만든 백업을 써 보세요.";
    case "READ_FAILED":
      return "파일을 읽지 못했어요. 다시 골라 주세요.";
  }
}

/** What an import did: how many of each kind were written, and how many records had no place. */
export function importSummaryMessage(summary: ImportSummary): string {
  const written = [
    summary.places > 0 && `장소 ${summary.places}`,
    summary.records > 0 && `물건 ${summary.records}`,
    summary.photos > 0 && `사진 ${summary.photos}`,
  ].filter(Boolean);

  const skipped =
    summary.skippedRecords > 0
      ? `장소를 찾지 못해 건너뛴 물건 ${summary.skippedRecords}개`
      : "";

  if (written.length === 0 && skipped === "") {
    return "새로 가져올 것이 없어요. 이미 모두 있어요.";
  }

  return [
    written.length > 0 ? `가져왔어요: ${written.join(" · ")}` : "",
    skipped,
  ]
    .filter(Boolean)
    .join(" · ");
}

const PAIRING_MESSAGES: Record<PairingLinkError | PairError, string> = {
  NOT_A_LINK:
    "연결 링크가 아니에요. 컴퓨터에서 만든 링크를 통째로 붙여 넣어 주세요.",
  INVALID_SERVER:
    "링크 안의 서버 주소가 올바르지 않아요. https 주소만 쓸 수 있어요.",
  INVALID_CODE: "링크 안의 코드가 올바르지 않아요. 링크를 새로 만들어 주세요.",
  CODE_REJECTED:
    "코드가 맞지 않거나 이미 썼거나 시간이 지났어요. 컴퓨터에서 링크를 새로 만들어 주세요.",
  TOO_MANY_TRIES:
    "틀린 시도가 너무 많아서 잠시 막혔어요. 1분쯤 뒤에 다시 해 주세요.",
  UNREACHABLE:
    "컴퓨터에 닿지 않았어요. 컴퓨터가 켜져 있고 같은 Tailscale에 연결돼 있는지 확인해 주세요.",
  BAD_ANSWER: "이 앱의 서버가 아닌 것 같아요. 링크의 주소를 확인해 주세요.",
  VERSION_MISMATCH:
    "서버와 앱의 버전이 맞지 않아요. 컴퓨터의 서버와 이 앱을 둘 다 최신으로 맞춘 뒤 다시 해 주세요.",
};

export function pairingErrorMessage(
  error: PairingLinkError | PairError,
): string {
  return PAIRING_MESSAGES[error];
}

/** The computer a server address names, as a person reads it: the host name and the port. */
const computerOf = (server: string): string => new URL(server).host;

/**
 * What is shown under the link field before connecting. The computer is named in plain letters
 * (the address inside the link is encoded and may be cut off on a phone), because tapping
 * "연결" sends the person's items and photos there. Nothing is shown for an empty field, and the
 * one-time code is never shown.
 */
export function linkPreviewMessage(
  parsed: Result<PairingLink, PairingLinkError> | undefined,
): string {
  if (parsed === undefined) {
    return "";
  }

  if (!parsed.ok) {
    return pairingErrorMessage(parsed.error);
  }

  return `연결할 컴퓨터: ${computerOf(parsed.value.server)}. 내가 만든 링크일 때만 연결하세요. 연결하면 물건과 사진을 이 컴퓨터로 보내요.`;
}

/** Asked right before connecting: the last chance to see which computer will get the data. */
export function connectConfirmMessage(server: string): string {
  return `${computerOf(server)} 컴퓨터에 연결해서 물건과 사진을 보낼까요? 내가 만든 링크가 아니면 취소하세요.`;
}

/** Which computer the phone is paired with. Only the host name is shown, never the token. */
export function connectionStatusMessage(
  connection: Connection | undefined,
  sendingNotReady = false,
): string {
  if (connection === undefined) {
    return "연결 안 됨. 컴퓨터에서 만든 링크를 붙여 넣으면 연결돼요.";
  }

  const connected = `연결됨: ${new URL(connection.server).hostname}`;

  // The pairing is intact, but the app could not get ready to send at start (often a full phone).
  return sendingNotReady
    ? `${connected}. 보내기를 준비하지 못했어요. 저장 공간을 확인하고 앱을 다시 열어 주세요.`
    : connected;
}

/** Said when the backup is bigger than this app can load again, so it was not made. */
export function backupTooBigMessage(withPhotos: boolean): string {
  return withPhotos
    ? "백업이 너무 커서 만들지 않았어요. “사진도 담기”를 끄고 다시 해 보세요."
    : "백업이 너무 커서 만들지 않았어요. 물건이 아주 많아요. 나눠서 정리해 주세요.";
}

type InstallHintShown = Exclude<InstallHint, "none">;

const INSTALL_TEXTS: Record<
  InstallHintShown,
  { title: string; body: string; action?: string }
> = {
  "ios-steps": {
    title: "홈 화면에 추가해서 쓰세요",
    body: "Safari에서만 쓰다가 한동안 열지 않으면 아이폰이 적어 둔 것을 지울 수 있어요. 공유 버튼(네모에서 화살표가 나온 모양)을 누르고 “홈 화면에 추가”를 고른 뒤, 그 아이콘으로 열어 쓰세요.",
  },
  "install-button": {
    title: "앱으로 설치해서 쓰세요",
    body: "앱처럼 바로 열려요. 인터넷이 없어도 열려요.",
    action: "앱으로 설치",
  },
  "safari-dock": {
    title: "Dock에 추가해서 쓰세요",
    // The macOS version comes from the settings, so the sentence cannot go out of date.
    body: `화면 위쪽 메뉴 막대에서 “파일”을 누르고 “Dock에 추가”를 고르세요. 앱처럼 따로 열려요. 메뉴에 “Dock에 추가”가 없으면 이 맥에서는 쓸 수 없어요(macOS ${clientConfig.install.dockMinMacOs} 이상에서 돼요).`,
  },
  "android-menu": {
    title: "Chrome 메뉴에서 앱으로 추가하세요",
    body: "Chrome 오른쪽 위 메뉴(점 세 개)에서 “앱 설치” 또는 “홈 화면에 추가”를 누르세요.",
  },
  "open-in-browser": {
    title: "브라우저에서 열어 주세요",
    body: "지금 보는 곳(카카오톡 같은 앱 안의 화면)에서는 홈 화면에 추가할 수 없어요. 메뉴에서 “다른 브라우저로 열기”를 눌러 아이폰은 Safari, 안드로이드는 Chrome으로 열어 주세요.",
  },
};

/** The same advice for an iPhone: the browser and the home-screen app keep their records apart. */
const PHONE_MOVE_NOTE =
  "이미 저장한 기록이 있다면, 옮기기 전에 설정에서 “지금 백업하기”를 하고 새로 연 곳의 설정에서 “백업 불러오기”를 하세요. 브라우저와 홈 화면 앱은 기록을 따로 저장해요.";

/**
 * Said when the person has already saved things and is about to open the app somewhere new, where
 * the records start empty. Each place the person moves to is named in its own words. Chrome (the
 * install button) is not here: it keeps one store for the tab and the app.
 */
const MOVE_RECORDS_NOTES: Partial<Record<InstallHintShown, string>> = {
  "ios-steps": PHONE_MOVE_NOTE,
  "open-in-browser": PHONE_MOVE_NOTE,
  // Apple's page "Use Safari web apps on Mac" (https://support.apple.com/en-my/104996, read
  // 2026-12-23) says a web app "shares no browsing history, cookies, website data or settings" with
  // Safari. It does not name IndexedDB, which is read as part of the website data. Not seen on a Mac.
  "safari-dock":
    "이미 저장한 기록이 있다면, Dock에 추가하기 전에 설정에서 “지금 백업하기”를 하고 Dock에서 연 앱의 설정에서 “백업 불러오기”를 하세요. 사파리와 Dock 앱은 기록을 따로 저장해요.",
};

/**
 * The words of one install hint. `action` is the label of a button, only for the one-tap install.
 * `hasRecords` adds the backup note to the hints that move the person somewhere else.
 */
export function installHintTexts(
  hint: InstallHintShown,
  hasRecords = false,
): {
  title: string;
  body: string;
  action?: string;
} {
  const texts = INSTALL_TEXTS[hint];
  const note = MOVE_RECORDS_NOTES[hint];

  return hasRecords && note !== undefined
    ? { ...texts, body: `${texts.body} ${note}` }
    : texts;
}

/** The words of the first screen and of the screen for one thing or one place. */
export const browseTexts = {
  back: "뒤로",
  count: (n: number): string => `${n}개`,
  found: (n: number): string => `${n}개를 찾았어요`,
  others: (n: number): string => `같은 곳에 있는 것 ${n}`,
  openPhoto: (name: string): string => `${name} 사진 크게 보기`,
  putHere: "넣기",
  places: "장소",
  homeMeta: (places: number, things: number): string =>
    `${places}개의 장소 · ${things}개의 물건`,
  allPlaces: "전체 장소",
  things: (n: number): string => `물건 ${n}개`,
  more: (n: number): string => `+${n}`,
} as const;

/** The words of the steps of putting something away. */
export const addTexts = {
  title: { where: "어디에 뒀나요", new: "새 장소", what: "무엇을 뒀나요" },
  newPlace: "새 장소",
  newPlaceShot: "새 장소 찍기",
  exists: "이미 있는 장소예요. 그 장소에 넣어요.",
} as const;

const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
/** How many syllables share one first consonant and vowel: the remainder is the final consonant. */
const FINALS = 28;
/** The final consonant ㄹ takes "로" like a syllable with none. */
const FINAL_RIEUL = 8;

/** A place name with "to" after it: 로 or 으로, or both when the last letter is not Korean. */
export function toward(name: string): string {
  const code = name.charCodeAt(name.length - 1);
  if (!(code >= HANGUL_FIRST && code <= HANGUL_LAST)) {
    return `${name}(으)로`;
  }
  const final = (code - HANGUL_FIRST) % FINALS;

  return final === 0 || final === FINAL_RIEUL ? `${name}로` : `${name}으로`;
}

const ONE_BASED = 1;

/** Month and day; the year too when it is not this year. */
export function shortDate(at: number, now: number): string {
  const date = new Date(at);
  const day = `${date.getMonth() + ONE_BASED}월 ${date.getDate()}일`;
  const year = date.getFullYear();

  return year === new Date(now).getFullYear() ? day : `${year}년 ${day}`;
}

/** When a thing was put away. The year is said only when it is not this year. */
export function savedOn(at: number, now: number): string {
  return `${shortDate(at, now)}에 넣었어요`;
}

/** Deleting an item from a result card: the button, the question that follows, and the failure line. */
export function deleteTexts(title: string): {
  label: string;
  ask: string;
  confirm: string;
  cancel: string;
  failed: string;
  deletedNotRedrawn: string;
} {
  return {
    label: "지우기",
    ask: `“${title}”을(를) 지울까요? 장소는 그대로 남아요. 지운 물건은 되살릴 수 없어요.`,
    confirm: "지우기",
    cancel: "취소",
    failed: "지우지 못했어요. 잠시 뒤 다시 해 보세요.",
    deletedNotRedrawn: "지웠어요. 목록은 화면을 다시 열면 맞춰져요.",
  };
}

/** Moving an item to another place from its result card: the button, the form's words and the failure lines. */
export function moveTexts(title: string): {
  label: string;
  ask: string;
  placeholder: string;
  confirm: string;
  cancel: string;
  failed: string;
  changedNotRedrawn: string;
  nowHere: string;
  newPlace: string;
  confirmTo: (place: string) => string;
} {
  return {
    label: "옮기기",
    ask: `“${title}”을(를) 어디로 옮길까요?`,
    placeholder: "새 장소 이름",
    confirm: "옮기기",
    cancel: "취소",
    failed: "옮기지 못했어요. 잠시 뒤 다시 해 보세요.",
    changedNotRedrawn: "옮겼어요. 목록은 화면을 다시 열면 맞춰져요.",
    nowHere: "지금 여기",
    newPlace: addTexts.newPlace,
    confirmTo: (place: string) => `${toward(place)} 옮기기`,
  };
}

/** Why a move was refused, in words a person can act on. */
export function moveErrorMessage(
  error: MoveRecordError,
  rules: NameRules = sharedConfig.limits,
): string {
  const messages: Record<MoveRecordError, string> = {
    RECORD_NOT_FOUND: "이 물건은 이미 지워졌어요.",
    PLACE_REQUIRED: "옮길 장소를 적어 주세요.",
    PLACE_NAME_TOO_LONG: `장소 이름은 ${rules.nameMaxLength}자까지 적을 수 있어요.`,
    SAME_PLACE: "이미 그 장소에 있어요.",
  };
  return messages[error];
}

/** The "beta" badge by the title and the version line at the end of settings. */
export function versionTexts(version: AppVersion): {
  badge: string;
  note: string;
} {
  if (version.label === "") {
    return { badge: "", note: "" };
  }

  return version.beta
    ? {
        badge: "베타",
        note: `버전 ${version.label} · 베타 버전이에요. 오류가 있을 수 있으니 백업을 해 두세요.`,
      }
    : { badge: "", note: `버전 ${version.label}` };
}

/** The words that go with the link when the app is passed on. Nothing of the sender is in them. */
export function shareTexts(): { title: string; text: string } {
  return {
    title: "제자리",
    text: "물건을 어디에 뒀는지 사진으로 기억해 두는 앱이에요. 설치 없이 링크만 열면 돼요.",
  };
}

const SHARE_RESULT_MESSAGES: Record<ShareResult, string> = {
  shared: "링크를 보냈어요.",
  copied: "링크를 복사했어요. 카카오톡이나 문자에 붙여 넣으세요.",
  cancelled: "보내기를 취소했어요.",
  failed: "보내지 못했어요. 위 주소를 길게 눌러 복사해 주세요.",
};

export function shareResultMessage(result: ShareResult): string {
  return SHARE_RESULT_MESSAGES[result];
}

/** The hint in the backup card. The web wording is also written in index.html. */
export function backupHintText(native: boolean): string {
  return native
    ? "폰을 바꾸거나 앱을 지우면 백업 파일로만 되살릴 수 있어요."
    : "폰을 바꾸거나 브라우저 데이터가 지워지면 백업 파일로만 되살릴 수 있어요.";
}

/** The line in the backup card about when the last backup was made. */
export function lastBackupLine(
  lastBackupAt: number | undefined,
  now: number,
): string {
  // A time in the future (a clock that was wrong) cannot be shown as a date.
  if (lastBackupAt === undefined || lastBackupAt > now) {
    return "아직 백업한 적 없어요.";
  }

  const days = daysSince(lastBackupAt, now);

  return days === 0 ? "마지막 백업: 오늘" : `마지막 백업: ${days}일 전`;
}

/** The card on the find screen that asks for a backup. `action` is the button's label. */
export function backupReminderTexts(
  state: Exclude<BackupState, { kind: "none" }>,
  native = false,
): {
  title: string;
  body: string;
  action: string;
} {
  const action = "백업하러 가기";
  const lost = native ? "앱을 지우면" : "브라우저가 데이터를 지우면";

  return state.kind === "never"
    ? {
        title: "아직 백업하지 않았어요",
        body: `앱에서 되살릴 수 있는 건 백업 파일뿐이에요. 폰을 바꾸거나 ${lost} 백업 파일이 없을 때 되살릴 수 없어요. 설정에서 백업 파일을 만들어 메일이나 파일 앱에 보관해 두세요.`,
        action,
      }
    : {
        title: `백업한 지 ${state.days}일이 지났어요`,
        body: "그사이 넣은 기록은 백업 파일에 없어서, 지워지면 앱에서 되살릴 수 없어요. 설정에서 새 백업 파일을 만들어 보관해 두세요.",
        action,
      };
}

const DELIVERED_MESSAGES: Record<DeliveryResult, string> = {
  shared: "백업을 보냈어요.",
  downloaded: "백업 파일을 내려받았어요. 파일 앱에서 확인해 보세요.",
  cancelled: "백업 보내기를 취소했어요.",
};

export function deliveredMessage(result: DeliveryResult): string {
  return DELIVERED_MESSAGES[result];
}

/** The words of the first-run guide. `spaces` are the ones offered for each kind of place. */
export const onboardingTexts = {
  whereTitle: "어디부터\n정리할까요?",
  whereSub:
    "물건을 어디 뒀는지 사진으로 적어 두는 앱이에요. 한 곳부터 시작하면 돼요.",
  areas: [
    {
      name: "우리 집",
      hint: "옷장 · 서랍장 · 신발장",
      spaces: ["옷장", "서랍장", "신발장", "창고"],
    },
    {
      name: "회사 · 작업실",
      hint: "책상 · 캐비닛",
      spaces: ["책상 서랍", "캐비닛", "선반", "사물함"],
    },
    { name: "다른 한 곳", hint: "이름은 직접 정해요", spaces: [] },
  ],
  next: "계속",
  skip: "건너뛰기",
  shootTitle: "공간을 먼저\n찍어 두세요",
  shootSub:
    "미리 찍어 두면 물건을 넣을 때 사진만 누르면 돼요. 정면에서, 문을 열고 찍으면 알아보기 쉬워요.",
  shoot: "눌러서 찍기",
  retake: "다시 찍기",
  addSpace: "공간 직접 추가",
  spaceName: "공간 이름",
  back: "이전",
  start: (n: number): string => `${n}곳으로 시작`,
  nothingYet: "사진을 찍으면 시작할 수 있어요",
  later: "나중에 찍을게요",
} as const;

/** Names offered under an empty field, to be tapped instead of typed. */
export const suggestedNames = {
  places: ["옷장", "서랍장", "신발장", "책상 서랍", "창고", "베란다"],
  things: ["겨울 옷", "여권", "충전기", "이불", "공구", "상비약"],
} as const;

/** The words on the buttons of putting something away: when one waits, it says for what. */
export const nextLabel = (named: boolean): string =>
  named ? "다음" : "장소 이름을 골라 주세요";
export const saveLabel = (named: boolean): string =>
  named ? "저장" : "물건 이름을 적어 주세요";
