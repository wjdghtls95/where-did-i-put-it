import { sharedConfig } from "../../shared/config";
import { parseServerUrl } from "../../shared/contract/serverUrl";
import type { Result } from "../../shared/domain/records";
import { clientConfig } from "../config";

/** What a pairing link carries: which server to talk to, and the one-time code to trade. */
export type PairingLink = { server: string; code: string };

export type PairingLinkError = "NOT_A_LINK" | "INVALID_SERVER" | "INVALID_CODE";

const HASH = "#";

/** The part after the "#" of a pasted link, or of a bare `server=…&code=…`. Nothing if neither. */
function fragmentOf(text: string): string {
  const at = text.indexOf(HASH);

  return at >= 0 ? text.slice(at + HASH.length) : text;
}

/**
 * Reads a pairing link, as the server prints it or as pasted by hand. The server address is
 * checked like any other (https only, nothing hidden in it) and the code must have the exact shape
 * the server hands out, so a wrong paste is refused before anything is sent.
 */
export function parsePairingLink(
  text: string,
): Result<PairingLink, PairingLinkError> {
  const fields = clientConfig.sync.linkFields;
  const params = new URLSearchParams(fragmentOf(text.trim()));

  // A link that mentions neither field is not about pairing at all.
  if (!params.has(fields.server) && !params.has(fields.code)) {
    return { ok: false, error: "NOT_A_LINK" };
  }

  // The same field twice is how a trick link could hide a second server: refuse, do not pick one.
  if (
    params.getAll(fields.server).length > 1 ||
    params.getAll(fields.code).length > 1
  ) {
    return { ok: false, error: "NOT_A_LINK" };
  }

  const server = parseServerUrl(params.get(fields.server) ?? "");

  if (!server.ok) {
    return { ok: false, error: "INVALID_SERVER" };
  }

  const code = params.get(fields.code) ?? "";

  if (!sharedConfig.sync.pairing.codePattern.test(code)) {
    return { ok: false, error: "INVALID_CODE" };
  }

  return { ok: true, value: { server: server.value, code } };
}

/** The parts of the page's window this needs, so a test needs no browser. */
export type AddressWindow = {
  location: { hash: string; pathname: string; search: string };
  history: { replaceState(data: null, unused: string, url: string): void };
};

/** What watching the address needs from the window. */
export type WatchedWindow = AddressWindow & {
  addEventListener(type: "hashchange", listener: () => void): void;
  removeEventListener(type: "hashchange", listener: () => void): void;
};

/**
 * Hands over a pairing link that appears in the address while the app is already open (a link
 * opened in the same tab only changes the part after "#", so the app does not start again). Each
 * link is taken out of the address at once, like one found at the start. Returns a way to stop.
 */
export function watchForPairingLinks(
  win: WatchedWindow,
  onLink: (link: string) => void,
): () => void {
  const listener = () => {
    const link = takeLinkFromAddress(win);

    if (link !== undefined) {
      onLink(link);
    }
  };

  win.addEventListener("hashchange", listener);

  return () => win.removeEventListener("hashchange", listener);
}

/**
 * Takes a pairing link out of the page's address. Opening the link starts the app with the link
 * after the "#"; it is removed from the address and the history at once, so the one-time code does
 * not stay there. An address with some other "#" is left alone.
 */
export function takeLinkFromAddress(win: AddressWindow): string | undefined {
  const { hash, pathname, search } = win.location;
  const fields = clientConfig.sync.linkFields;
  const params = new URLSearchParams(fragmentOf(hash));

  if (!params.has(fields.server) && !params.has(fields.code)) {
    return undefined;
  }

  win.history.replaceState(null, "", `${pathname}${search}`);

  return hash;
}
