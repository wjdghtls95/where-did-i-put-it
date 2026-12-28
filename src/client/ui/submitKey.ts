/** What a keyboard event says that matters here (a real KeyboardEvent has all three). */
export type KeyInfo = { key: string; isComposing: boolean; keyCode: number };

/** Some browsers report a key pressed while a word is still being composed with this code. */
const IME_PROCESSING_KEY_CODE = 229;

/**
 * True when the key should send the form: Enter, but not the Enter that finishes a Korean (or
 * Japanese, Chinese) word still being composed, which would send half a word.
 */
export function isSubmitKey(event: KeyInfo): boolean {
  return (
    event.key === "Enter" &&
    !event.isComposing &&
    event.keyCode !== IME_PROCESSING_KEY_CODE
  );
}
