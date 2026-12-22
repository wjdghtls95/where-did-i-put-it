const HEX_RADIX = 16;
/** A byte is written with this many hex digits. */
export const HEX_CHARS_PER_BYTE = 2;

/** Bytes as lowercase hex, two digits each: [0, 171] becomes "00ab". */
export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) =>
    b.toString(HEX_RADIX).padStart(HEX_CHARS_PER_BYTE, "0"),
  ).join("");
}
