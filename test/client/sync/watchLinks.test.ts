import { describe, expect, test, vi } from "vitest";
import { watchForPairingLinks } from "../../../src/client/sync/pairingLink";

const CODE = "0123456789abcdef0123456789abcdef";

/** A stand-in for the window: its address, its history, and the listeners it was given. */
function fakeWindow(hash: string) {
  const listeners = new Map<string, () => void>();
  const replaceState = vi.fn();
  const win = {
    location: { hash, pathname: "/app/", search: "" },
    history: { replaceState },
    addEventListener: (type: string, listener: () => void) => {
      listeners.set(type, listener);
    },
    removeEventListener: (type: string) => {
      listeners.delete(type);
    },
  };

  return {
    win,
    replaceState,
    listeners,
    /** The address changes (as when a link is opened in the tab that is already open). */
    navigateTo(next: string) {
      win.location.hash = next;
      listeners.get("hashchange")?.();
    },
  };
}

describe("watchForPairingLinks", () => {
  test("hands over a link that appears in the address later, and removes it from the address", () => {
    const { win, navigateTo, replaceState } = fakeWindow("");
    const onLink = vi.fn();
    watchForPairingLinks(win, onLink);

    navigateTo(`#server=x&code=${CODE}`);

    expect(onLink).toHaveBeenCalledWith(`#server=x&code=${CODE}`);
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  test("ignores an address change that is not a pairing link", () => {
    const { win, navigateTo, replaceState } = fakeWindow("");
    const onLink = vi.fn();
    watchForPairingLinks(win, onLink);

    navigateTo("#section");

    expect(onLink).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
  });

  test("hands over each new link, one by one", () => {
    const { win, navigateTo } = fakeWindow("");
    const onLink = vi.fn();
    watchForPairingLinks(win, onLink);

    navigateTo(`#code=${CODE}`);
    navigateTo(`#code=${CODE.toUpperCase()}`);

    expect(onLink).toHaveBeenCalledTimes(2);
  });

  test("stops watching when asked", () => {
    const { win, listeners } = fakeWindow("");
    const stop = watchForPairingLinks(win, vi.fn());

    stop();

    expect(listeners.has("hashchange")).toBe(false);
  });
});
