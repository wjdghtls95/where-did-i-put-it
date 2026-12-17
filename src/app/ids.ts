export type CryptoLike = {
  randomUUID?: () => string;
  getRandomValues: (array: Uint8Array<ArrayBuffer>) => unknown;
};

/**
 * Makes unique record ids.
 * `randomUUID` only exists on secure pages (https or localhost), so over plain http
 * (for example a phone opening a dev server by IP) an id is built from `getRandomValues`,
 * which is available everywhere.
 */
export function createIdGenerator(crypto: CryptoLike): () => string {
  return () => {
    if (crypto.randomUUID) {
      return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    // Version 4 and variant bits, as in a standard random UUID.
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };
}
