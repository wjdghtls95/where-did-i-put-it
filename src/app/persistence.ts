export type PersistenceResult = "granted" | "denied" | "unsupported";

export type StorageManagerLike = {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
};

/**
 * Asks the browser to keep this site's data and not clear it when space is low.
 * The answer is not guaranteed, so the screen shows it and backups stay important.
 */
export async function requestPersistence(
  storage: StorageManagerLike | undefined,
): Promise<PersistenceResult> {
  if (!storage?.persist) {
    return "unsupported";
  }
  try {
    if (storage.persisted && (await storage.persisted())) {
      return "granted";
    }
    return (await storage.persist()) ? "granted" : "denied";
  } catch {
    return "unsupported";
  }
}
