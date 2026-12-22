import { randomBytes } from "node:crypto";
import {
  access,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { validateId } from "../shared/contract/validate";

export type PhotoFileErrorCode =
  | "PHOTO_PATH_INVALID"
  | "PHOTO_WRITE_FAILED"
  | "PHOTO_READ_FAILED";

export class PhotoFileError extends Error {
  constructor(
    readonly code: PhotoFileErrorCode,
    options?: { cause?: unknown },
  ) {
    super(code, options);
    this.name = "PhotoFileError";
  }
}

const EXTENSION = ".jpg";
const TEMP_SUFFIX = ".tmp";
const TEMP_NAME_BYTES = 6;
/** Only this user may read the folder and the files. */
const FOLDER_MODE = 0o700;
const FILE_MODE = 0o600;

export type PhotoFiles = {
  write: (id: string, bytes: Uint8Array) => Promise<void>;
  read: (id: string) => Promise<Uint8Array | undefined>;
  has: (id: string) => Promise<boolean>;
};

const isMissing = (error: unknown) =>
  (error as { code?: string } | null)?.code === "ENOENT";

/**
 * Keeps photos as files named after their id. The id is checked again here even though the
 * request was already checked, because this is the last step before a path is built.
 */
export function createPhotoFiles(folder: string): PhotoFiles {
  const pathOf = (id: string): string => {
    if (!validateId(id).ok) {
      throw new PhotoFileError("PHOTO_PATH_INVALID");
    }
    return join(folder, `${id}${EXTENSION}`);
  };

  return {
    async write(id, bytes) {
      const target = pathOf(id);
      const temp = `${target}.${randomBytes(TEMP_NAME_BYTES).toString("hex")}${TEMP_SUFFIX}`;
      try {
        await mkdir(folder, { recursive: true, mode: FOLDER_MODE });
        // Written under another name first, so a crash never leaves a half-written photo.
        await writeFile(temp, bytes, { flag: "wx", mode: FILE_MODE });
        await rename(temp, target);
      } catch (error) {
        await unlink(temp).catch(() => undefined);
        throw new PhotoFileError("PHOTO_WRITE_FAILED", { cause: error });
      }
    },
    async read(id) {
      const target = pathOf(id);
      try {
        return new Uint8Array(await readFile(target));
      } catch (error) {
        if (isMissing(error)) {
          return undefined;
        }
        throw new PhotoFileError("PHOTO_READ_FAILED", { cause: error });
      }
    },
    async has(id) {
      const target = pathOf(id);
      try {
        await access(target);
        return true;
      } catch (error) {
        if (isMissing(error)) {
          return false;
        }
        throw new PhotoFileError("PHOTO_READ_FAILED", { cause: error });
      }
    },
  };
}
