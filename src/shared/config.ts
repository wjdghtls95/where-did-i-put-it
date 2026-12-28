/**
 * Values the client and a later server must agree on. Change a value here, nowhere else.
 * Code that needs a value takes it as a parameter and uses these as the default, so tests can
 * pass small values to check a boundary.
 */
export type SharedConfig = {
  limits: {
    /** The most characters in an item name or a place name. */
    nameMaxLength: number;
  };
  deleted: {
    /**
     * What a deleted item is called from then on. The real name is forgotten, but a record always
     * has a name (the server refuses an empty one), so this stands in for it.
     */
    placeholderName: string;
  };
  photo: {
    /** The longest side of a stored photo, in pixels. */
    maxSide: number;
    /** The biggest picture file that is accepted, in bytes. */
    maxFileBytes: number;
  };
  /** The backup file: how it is named and which layout it has. */
  backup: {
    /** Written in every backup, so a different JSON file is not mistaken for one. */
    format: string;
    /** Raised when the layout changes in a way an older app could not read. */
    version: number;
  };
  /** The agreement between the phone and a server (see `shared/contract`). */
  sync: {
    /** Bumped when the agreement changes in a way an older side cannot follow. */
    apiVersion: number;
    /** Ids are made by the phone; this is what a server accepts, so an id can never name a path. */
    idPattern: RegExp;
    idMaxLength: number;
    /** The only picture type the phone stores (it re-encodes every photo as JPEG). */
    photoMime: string;
    /** The biggest stored photo a server accepts, in bytes. */
    maxPhotoBytes: number;
    /** A sha256 checksum as lowercase hex. */
    sha256Pattern: RegExp;
    sha256Length: number;
    /** The HTTP statuses the contract uses for errors. */
    statuses: readonly number[];
    /** Pairing a new phone with a one-time code. */
    pairing: { codePattern: RegExp; defaultName: string };
    /** The statuses the phone tells apart when it reads an answer. */
    http: {
      ok: number;
      created: number;
      badRequest: number;
      unauthorized: number;
      conflict: number;
      tooBig: number;
    };
    /** Header names (lowercase, as Node reports them) that carry the facts about a photo. */
    headers: {
      contentType: string;
      sha256: string;
      width: string;
      height: string;
      createdAt: string;
      requestId: string;
    };
  };
};

export const sharedConfig = {
  limits: { nameMaxLength: 100 },
  deleted: { placeholderName: "(지운 물건)" },
  photo: { maxSide: 1280, maxFileBytes: 30 * 1024 * 1024 },
  backup: { format: "where-did-i-put-it-backup", version: 1 },
  sync: {
    apiVersion: 1,
    idPattern: /^[A-Za-z0-9-]+$/,
    idMaxLength: 64,
    photoMime: "image/jpeg",
    maxPhotoBytes: 5 * 1024 * 1024,
    sha256Pattern: /^[0-9a-f]{64}$/,
    sha256Length: 64,
    statuses: [400, 401, 409, 413, 429],
    pairing: { codePattern: /^[0-9a-f]{32}$/, defaultName: "phone" },
    http: {
      ok: 200,
      created: 201,
      badRequest: 400,
      unauthorized: 401,
      conflict: 409,
      tooBig: 413,
    },
    headers: {
      contentType: "content-type",
      sha256: "x-sha256",
      width: "x-photo-width",
      height: "x-photo-height",
      createdAt: "x-photo-created-at",
      requestId: "x-request-id",
    },
  },
} as const satisfies SharedConfig;

export type NameRules = SharedConfig["limits"];
export type PhotoRules = SharedConfig["photo"];
export type SyncRules = SharedConfig["sync"];
