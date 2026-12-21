export type CryptoLike = {
  randomUUID?: () => string;
  getRandomValues: (array: Uint8Array<ArrayBuffer>) => unknown;
};

// A random UUID (version 4) is 16 random bytes in which a few bits are fixed
// so that readers can tell the version and the layout.
const UUID_BYTES = 16;
const VERSION_BYTE = 6;
const VERSION_KEEP_BITS = 0x0f;
const VERSION_FOUR = 0x40;
const VARIANT_BYTE = 8;
const VARIANT_KEEP_BITS = 0x3f;
const VARIANT_RFC4122 = 0x80;
const HEX_RADIX = 16;
// How many bytes go into each dash-separated group: 8-4-4-4-12 hex digits.
const UUID_GROUP_BYTES = [4, 2, 2, 2, 6] as const;

function setBits(
  bytes: Uint8Array,
  index: number,
  keep: number,
  set: number,
): void {
  bytes[index] = ((bytes[index] ?? 0) & keep) | set;
}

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
    const bytes = new Uint8Array(UUID_BYTES);
    crypto.getRandomValues(bytes);
    setBits(bytes, VERSION_BYTE, VERSION_KEEP_BITS, VERSION_FOUR);
    setBits(bytes, VARIANT_BYTE, VARIANT_KEEP_BITS, VARIANT_RFC4122);
    const hex = Array.from(bytes, (b) =>
      b.toString(HEX_RADIX).padStart(2, "0"),
    ).join("");
    let offset = 0;
    return UUID_GROUP_BYTES.map((size) => {
      const group = hex.slice(offset * 2, (offset + size) * 2);
      offset += size;
      return group;
    }).join("-");
  };
}
