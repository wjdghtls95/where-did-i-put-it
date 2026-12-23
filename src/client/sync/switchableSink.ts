import type { RemoteSink } from "./sink";

/** A sink that can be pointed at another one while the app runs. */
export type SwitchableSink = RemoteSink & {
  /** From now on, answers like `next`. */
  use(next: RemoteSink): void;
};

/**
 * The sending engine is built once, but the phone can be paired or disconnected at any time. This
 * stands between them: the engine keeps one sink, and pairing changes what is behind it.
 */
export function createSwitchableSink(first: RemoteSink): SwitchableSink {
  let current = first;

  return {
    use(next) {
      current = next;
    },
    isConfigured: () => current.isConfigured(),
    putPhoto: (photo) => current.putPhoto(photo),
    putPlace: (place) => current.putPlace(place),
    putRecord: (record) => current.putRecord(record),
  };
}
