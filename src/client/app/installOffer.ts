/** What Chrome on Android sends when the app can be installed: an event that can open the dialog. */
type OfferEvent = Event & { prompt(): Promise<void> };

/** The one part of the window this listens to. */
export type OfferTarget = {
  addEventListener(type: string, listener: (event: Event) => void): void;
};

export type InstallOffer = {
  /** True while Chrome has offered an install that has not been used. */
  available(): boolean;
  /** True once the app was installed during this visit. */
  installed(): boolean;
  /** Opens the install dialog. The offer can be used once; with no offer nothing happens. */
  prompt(): Promise<void>;
  /** Calls `listener` whenever an offer arrives or the app is installed. */
  onChange(listener: () => void): void;
};

/**
 * Keeps what Chrome says about installing the app. It must be created at the very start of the
 * page: Chrome can send its offer while the page is still opening its storage, and an offer that
 * nobody was listening for is lost, which would leave the person with menu steps and no button.
 */
export function createInstallOffer(target: OfferTarget): InstallOffer {
  let offered: OfferEvent | undefined;
  let installed = false;
  const listeners: Array<() => void> = [];

  /** One listener that fails must not keep the others from hearing. */
  const tell = () => {
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // Nothing to do: the listener's own problem.
      }
    }
  };

  target.addEventListener("beforeinstallprompt", (event) => {
    // Without this Chrome shows its own small bar, and the page's button would not be the one way.
    event.preventDefault();

    if (installed) {
      return;
    }

    offered = event as OfferEvent;
    tell();
  });

  target.addEventListener("appinstalled", () => {
    installed = true;
    offered = undefined;
    tell();
  });

  return {
    available: () => offered !== undefined,
    installed: () => installed,
    async prompt() {
      const current = offered;

      // Used up whatever the person answers: an offer opens the dialog once.
      offered = undefined;
      await current?.prompt();
    },
    onChange(listener) {
      listeners.push(listener);
    },
  };
}
