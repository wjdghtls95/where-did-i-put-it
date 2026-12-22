const ALGORITHM = "SHA-256";
const HEX_RADIX = 16;
const HEX_CHARS_PER_BYTE = 2;

/** The sha256 of some bytes as lowercase hex, which the server checks the photo against. */
export async function sha256Hex(
  bytes: ArrayBuffer,
  subtle: {
    digest(algorithm: string, data: ArrayBuffer): Promise<ArrayBuffer>;
  },
): Promise<string> {
  const digest = new Uint8Array(await subtle.digest(ALGORITHM, bytes));
  return Array.from(digest, (b) =>
    b.toString(HEX_RADIX).padStart(HEX_CHARS_PER_BYTE, "0"),
  ).join("");
}
