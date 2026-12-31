import { clientConfig } from "../config";

/** What happened to the link: sent through the share sheet, copied, put aside, or not possible. */
export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/** The parts of the browser this needs, so a test can stand in for them. */
export type ShareEnv = {
  navigator: {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data: ShareData) => boolean;
    clipboard?: { writeText(text: string): Promise<void> };
  };
};

/** The parts of the page's address this reads. */
export type AddressParts = {
  origin: string;
  pathname: string;
  search: string;
  hash: string;
};

/** The name a browser gives to what happens when the person closes the share sheet. */
const CANCELLED_ERROR = "AbortError";

/** Addresses on this computer, which are fine for trying the app out but not for a friend. */
const LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1"];

/** Four numbers separated by dots, the way an IPv4 address is written. */
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/;

/** True for an address on a private network (home, office, Tailscale): a friend cannot open it. */
function isPrivateAddress(host: string): boolean {
  const match = IPV4.exec(host);

  if (match === null) {
    return false;
  }

  const [first, second] = [Number(match[1]), Number(match[2])];

  return clientConfig.share.privateIpv4Ranges.some(
    (range) =>
      first === range.first &&
      second >= range.secondFrom &&
      second <= range.secondTo,
  );
}

/**
 * The address to pass on: where the app is opened, with its folder and nothing else. What follows
 * a `#` or a `?` is left out: a pairing link keeps its one-time code after the `#`, and the part
 * after a `?` is whatever the visitor arrived with. Nothing is given for an address a friend
 * could not open (a file, a home network, a private tailnet name) or one that is not https.
 */
export function appAddress(address: AddressParts): string | undefined {
  let url: URL;

  try {
    url = new URL(address.origin);
  } catch {
    return undefined;
  }

  const local = LOCAL_HOSTS.includes(url.hostname);
  const secure =
    url.protocol === "https:" || (url.protocol === "http:" && local);

  if (!secure) {
    return undefined;
  }

  // An address written as numbers in the IPv6 way (in square brackets) is not worth passing on, and
  // most of them, such as the ones Tailscale hands out, are private. Hiding all of them is simplest.
  if (url.hostname.startsWith("[")) {
    return undefined;
  }

  const private_ =
    isPrivateAddress(url.hostname) ||
    clientConfig.share.unshareableHostSuffixes.some((suffix) =>
      url.hostname.endsWith(suffix),
    );

  return private_ ? undefined : `${url.origin}${address.pathname}`;
}

/**
 * The link to give a friend. The installed app is opened from inside itself, so it gives the
 * public web address; a web page gives the address it was opened at.
 */
export function appLink(
  address: AddressParts,
  native: boolean,
): string | undefined {
  return native ? clientConfig.share.publicUrl : appAddress(address);
}

/**
 * Passes the link on: through the share sheet (KakaoTalk, messages and so on) when the browser has
 * one, by copying it otherwise. Closing the share sheet is a choice, not a failure, so nothing is
 * copied then. Only the title, the words and the link are given out; nothing of the person's.
 */
export async function shareApp(
  env: ShareEnv,
  data: { title: string; text: string; url: string },
): Promise<ShareResult> {
  const nav = env.navigator;
  const sheet: ShareData = {
    title: data.title,
    text: data.text,
    url: data.url,
  };

  // Called on the navigator itself: a browser throws "Illegal invocation" otherwise.
  if (nav.share && (nav.canShare ? nav.canShare(sheet) : true)) {
    try {
      await nav.share(sheet);

      return "shared";
    } catch (error) {
      if (error instanceof Error && error.name === CANCELLED_ERROR) {
        return "cancelled";
      }
    }
  }

  if (nav.clipboard) {
    try {
      await nav.clipboard.writeText(data.url);

      return "copied";
    } catch {
      // Refused (a page that is not secure, or no permission): the person copies it by hand.
    }
  }

  return "failed";
}
