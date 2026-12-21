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
  photo: {
    /** The longest side of a stored photo, in pixels. */
    maxSide: number;
    /** The biggest picture file that is accepted, in bytes. */
    maxFileBytes: number;
  };
};

export const sharedConfig = {
  limits: { nameMaxLength: 100 },
  photo: { maxSide: 1280, maxFileBytes: 30 * 1024 * 1024 },
} as const satisfies SharedConfig;

export type NameRules = SharedConfig["limits"];
export type PhotoRules = SharedConfig["photo"];
