import type { Result } from "../domain/records";

/** The parts of a web address this check looks at, which a browser's or Node's `URL` provides. */
type UrlParts = {
  protocol: string;
  hostname: string;
  username: string;
  password: string;
  origin: string;
};

// `URL` exists in every browser and in Node, but this folder is compiled without either set of
// types, so it is declared here, for this file only.
declare const URL: new (text: string) => UrlParts;

/** The only server addresses that may use plain http: this computer itself (for development). */
const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

/**
 * Checks a server address and returns it without a path or trailing slash. Only https is accepted
 * (the token travels in every request), except for this computer, which is for development.
 */
export function parseServerUrl(text: string): Result<string, "INVALID_URL"> {
  let url: UrlParts;
  try {
    url = new URL(text.trim());
  } catch {
    return { ok: false, error: "INVALID_URL" };
  }
  const local = LOCAL_HOSTS.includes(url.hostname);
  const schemeOk =
    url.protocol === "https:" || (url.protocol === "http:" && local);
  if (!schemeOk || url.username !== "" || url.password !== "") {
    return { ok: false, error: "INVALID_URL" };
  }
  return { ok: true, value: url.origin };
}
