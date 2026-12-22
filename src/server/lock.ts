export type KeyedLock = {
  /** Runs `job` after every earlier job with the same key has finished. */
  run: <T>(key: string, job: () => Promise<T>) => Promise<T>;
  /** How many keys are being waited on. Zero when idle, so memory does not grow. */
  size: () => number;
};

/**
 * Keeps two requests for the same id (a photo sent twice at once) from interleaving, while
 * requests for different ids still run side by side.
 */
export function createKeyedLock(): KeyedLock {
  const tails = new Map<string, Promise<unknown>>();
  return {
    run: <T>(key: string, job: () => Promise<T>): Promise<T> => {
      const before = tails.get(key) ?? Promise.resolve();
      const run = async (): Promise<T> => {
        try {
          return await job();
        } finally {
          // Forget the key before the caller hears back, unless a later job is already queued.
          if (tails.get(key) === tail) {
            tails.delete(key);
          }
        }
      };
      const mine = before.then(run, run);
      const tail = mine.catch(() => undefined);
      tails.set(key, tail);
      return mine;
    },
    size: () => tails.size,
  };
}
