// A photo is stored in a backup as text, so the whole backup can be one plain file.
// This turns bytes into that text and back, without depending on a browser or on Node.

const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const PAD = "=";

/** Bytes in a group, and the characters they become. */
const BYTES_PER_GROUP = 3;
const CHARS_PER_GROUP = 4;

/** Where each of a group's four characters sits inside its 24 bits (six bits each, from the left). */
const SHIFT_FIRST = 18;
const SHIFT_SECOND = 12;
const SHIFT_THIRD = 6;

/** Where each of a group's three bytes sits inside its 24 bits (eight bits each, from the left). */
const BYTE_SHIFT_FIRST = 16;
const BYTE_SHIFT_SECOND = 8;

const SIX_BIT_MASK = 0b111111;
const BYTE_MASK = 0xff;

/** Text characters are looked up by their code, which is below this for every character we accept. */
const TABLE_SIZE = 128;
const NOT_A_CHARACTER = -1;

/** How many bytes are turned into text at a time, so a large photo does not build one huge string at once. */
const CHUNK_BYTES = BYTES_PER_GROUP * 16 * 1024;

/** The character for each six-bit value, as codes, so text can be built without many small strings. */
const CHARACTER_CODES = [...ALPHABET].map((character) =>
  character.charCodeAt(0),
);
const PAD_CODE = PAD.charCodeAt(0);

/** Each accepted character's value, found by its code. Anything else is `NOT_A_CHARACTER`. */
const VALUE_OF = new Int8Array(TABLE_SIZE).fill(NOT_A_CHARACTER);

for (const [value, code] of CHARACTER_CODES.entries()) {
  VALUE_OF[code] = value;
}

/** Bytes as base64 text. */
export function encodeBase64(bytes: Uint8Array): string {
  const pieces: string[] = [];

  for (let start = 0; start < bytes.length; start += CHUNK_BYTES) {
    const chunk = bytes.subarray(start, start + CHUNK_BYTES);
    const groups = Math.ceil(chunk.length / BYTES_PER_GROUP);
    const codes = new Uint8Array(groups * CHARS_PER_GROUP);

    for (let group = 0; group < groups; group += 1) {
      const at = group * BYTES_PER_GROUP;
      const a = chunk[at] ?? 0;
      const b = chunk[at + 1] ?? 0;
      const c = chunk[at + 2] ?? 0;
      const joined = (a << BYTE_SHIFT_FIRST) | (b << BYTE_SHIFT_SECOND) | c;
      const out = group * CHARS_PER_GROUP;

      codes[out] = CHARACTER_CODES[(joined >> SHIFT_FIRST) & SIX_BIT_MASK] ?? 0;
      codes[out + 1] =
        CHARACTER_CODES[(joined >> SHIFT_SECOND) & SIX_BIT_MASK] ?? 0;
      // A group with fewer than three bytes ends in "=" for each missing byte.
      codes[out + 2] =
        at + 1 < chunk.length
          ? (CHARACTER_CODES[(joined >> SHIFT_THIRD) & SIX_BIT_MASK] ?? 0)
          : PAD_CODE;
      codes[out + CHARS_PER_GROUP - 1] =
        at + 2 < chunk.length
          ? (CHARACTER_CODES[joined & SIX_BIT_MASK] ?? 0)
          : PAD_CODE;
    }

    pieces.push(String.fromCharCode(...codes));
  }

  return pieces.join("");
}

/** The value of the character at a place in the text, or `undefined` if it is not allowed there. */
function valueAt(text: string, index: number): number | undefined {
  // A character past the table (such as a Korean letter) finds nothing, which counts as not allowed.
  const value = VALUE_OF[text.charCodeAt(index)];

  return value === undefined || value === NOT_A_CHARACTER ? undefined : value;
}

/**
 * Base64 text back into bytes, or nothing when the text is not valid base64.
 *
 * It is strict on purpose: only the one correct spelling of each input is accepted (right length,
 * "=" only at the end, no stray bits), so two different texts never mean the same file.
 */
export function decodeBase64(text: string): Uint8Array | undefined {
  if (text.length % CHARS_PER_GROUP !== 0) {
    return undefined;
  }

  if (text === "") {
    return new Uint8Array();
  }

  const padding = text.endsWith(PAD + PAD) ? 2 : text.endsWith(PAD) ? 1 : 0;
  const realLength = text.length - padding;
  const bytes = new Uint8Array(
    (text.length / CHARS_PER_GROUP) * BYTES_PER_GROUP - padding,
  );

  let out = 0;

  for (let i = 0; i < text.length; i += CHARS_PER_GROUP) {
    // Characters past the real text (the padding) count as zero bits.
    const a = i < realLength ? valueAt(text, i) : 0;
    const b = i + 1 < realLength ? valueAt(text, i + 1) : 0;
    const c = i + 2 < realLength ? valueAt(text, i + 2) : 0;
    const d =
      i + CHARS_PER_GROUP - 1 < realLength
        ? valueAt(text, i + CHARS_PER_GROUP - 1)
        : 0;

    if (
      a === undefined ||
      b === undefined ||
      c === undefined ||
      d === undefined
    ) {
      return undefined;
    }

    const joined =
      (a << SHIFT_FIRST) | (b << SHIFT_SECOND) | (c << SHIFT_THIRD) | d;

    const group = [
      (joined >> BYTE_SHIFT_FIRST) & BYTE_MASK,
      (joined >> BYTE_SHIFT_SECOND) & BYTE_MASK,
      joined & BYTE_MASK,
    ];

    for (const value of group) {
      if (out < bytes.length) {
        bytes[out] = value;
        out += 1;
      } else if (value !== 0) {
        // Bits past the last real byte must be zero, or there would be two spellings of one input.
        return undefined;
      }
    }
  }

  return bytes;
}
