import { bytesToHex } from "../../shared/hex";

const ALGORITHM = "SHA-256";

/** The sha256 of some bytes as lowercase hex, which the server checks the photo against. */
export async function sha256Hex(
  bytes: ArrayBuffer,
  subtle: {
    digest(algorithm: string, data: ArrayBuffer): Promise<ArrayBuffer>;
  },
): Promise<string> {
  return bytesToHex(new Uint8Array(await subtle.digest(ALGORITHM, bytes)));
}
