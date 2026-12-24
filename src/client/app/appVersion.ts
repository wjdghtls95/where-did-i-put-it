import { clientConfig } from "../config";

export type AppVersion = {
  /** The version as written, or "" when the build did not say one. */
  label: string;
  /** True while the version is a beta (its pre-release part has the word "beta" as a whole part). */
  beta: boolean;
};

const NO_VERSION: AppVersion = { label: "", beta: false };

// Letters, digits and the dots, plus and minus a version is written with. Anything else (a tag, a
// space, a control character) is not a version, so it is never put on the screen.
const VERSION_SHAPE = /^[\d.A-Za-z+-]+$/;

/**
 * Reads the version the build was given. The build writes it from package.json, so the number is
 * kept in one place. Anything that is not written like a version gives nothing to show.
 */
export function readAppVersion(raw: unknown): AppVersion {
  if (typeof raw !== "string") {
    return NO_VERSION;
  }

  const label = raw.trim();

  if (
    label === "" ||
    label.length > clientConfig.version.maxLength ||
    !VERSION_SHAPE.test(label)
  ) {
    return NO_VERSION;
  }

  // "0.1.0-beta.1": the pre-release part starts at the first "-" and its parts are split by ".".
  const dash = label.indexOf("-");
  const preRelease = dash === -1 ? [] : label.slice(dash + 1).split(".");

  return { label, beta: preRelease.includes(clientConfig.version.betaWord) };
}
