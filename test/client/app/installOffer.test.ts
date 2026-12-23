import { describe, expect, test, vi } from "vitest";
import { createInstallOffer } from "../../../src/client/app/installOffer";

/** A stand-in for the window: it keeps what is listened for, and lets a test send an event. */
function fakeWindow() {
  const listeners = new Map<string, Array<(event: Event) => void>>();

  return {
    target: {
      addEventListener(type: string, listener: (event: Event) => void) {
        listeners.set(type, [...(listeners.get(type) ?? []), listener]);
      },
    },
    send(type: string, event: Event) {
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
    },
  };
}

/** What Chrome sends when it can install the app: an event with a `prompt` to open the dialog. */
const offerEvent = () => {
  const event = new Event("beforeinstallprompt", { cancelable: true });

  return Object.assign(event, { prompt: vi.fn(async () => undefined) });
};

describe("createInstallOffer", () => {
  test("has nothing before Chrome offers an install", () => {
    const { target } = fakeWindow();

    const offer = createInstallOffer(target);

    expect(offer.available()).toBe(false);
    expect(offer.installed()).toBe(false);
  });

  test("keeps an offer that came before anyone was ready to show it", () => {
    // The page opens its storage first, and Chrome may send the offer while that is going on.
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);

    send("beforeinstallprompt", offerEvent());
    const listener = vi.fn();
    offer.onChange(listener);

    expect(offer.available()).toBe(true);
  });

  test("keeps the browser from showing its own mini bar, so the page's button is the one way", () => {
    const { target, send } = fakeWindow();
    createInstallOffer(target);
    const event = offerEvent();

    send("beforeinstallprompt", event);

    expect(event.defaultPrevented).toBe(true);
  });

  test("tells whoever listens that an offer came", () => {
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);
    const listener = vi.fn();
    offer.onChange(listener);

    send("beforeinstallprompt", offerEvent());

    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("opens the install dialog once, then the offer is used up", async () => {
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);
    const event = offerEvent();
    send("beforeinstallprompt", event);

    await offer.prompt();

    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(offer.available()).toBe(false);
  });

  test("asking for the dialog with no offer does nothing and does not fail", async () => {
    const { target } = fakeWindow();

    await expect(createInstallOffer(target).prompt()).resolves.toBeUndefined();
  });

  test("a later offer (after the first was used) can be used again", async () => {
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);
    send("beforeinstallprompt", offerEvent());
    await offer.prompt();

    send("beforeinstallprompt", offerEvent());

    expect(offer.available()).toBe(true);
  });

  test("remembers that the app was installed, and drops the offer", () => {
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);
    send("beforeinstallprompt", offerEvent());

    send("appinstalled", new Event("appinstalled"));

    expect(offer.installed()).toBe(true);
    expect(offer.available()).toBe(false);
  });

  test("tells whoever listens that the app was installed", () => {
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);
    const listener = vi.fn();
    offer.onChange(listener);

    send("appinstalled", new Event("appinstalled"));

    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("an offer that comes after the install is ignored", () => {
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);
    send("appinstalled", new Event("appinstalled"));

    send("beforeinstallprompt", offerEvent());

    expect(offer.available()).toBe(false);
  });

  test("a listener that fails does not stop the others", () => {
    const { target, send } = fakeWindow();
    const offer = createInstallOffer(target);
    const second = vi.fn();
    offer.onChange(() => {
      throw new Error("broken");
    });
    offer.onChange(second);

    send("appinstalled", new Event("appinstalled"));

    expect(second).toHaveBeenCalledTimes(1);
  });
});
