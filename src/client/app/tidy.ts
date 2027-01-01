/**
 * Makes a photo taken in a dim or yellow room look calm and even, for showing only: the saved
 * photo is never changed. It takes out most of a colour cast, stretches the light from the darkest
 * to the brightest part, and softens the colours a little so that different photos sit together.
 */
export type Look = {
  /** How much of a colour cast is taken out, from nothing (0) to all of it (1). */
  castRemoval: number;
  /** The shares of pixels darker than black and darker than white after stretching. */
  darkest: number;
  lightest: number;
  /** The least difference between black and white that is stretched, so flat pictures stay flat. */
  minSpread: number;
  /** Below one lifts the middle tones. */
  gamma: number;
  /** How much of each colour is kept. */
  saturation: number;
  /** Where black and white end up: a lifted black reads softer than pure black. */
  black: number;
  white: number;
  /** Added to red, green and blue at the end. */
  warmth: readonly number[];
  /** How much red, green and blue each add to brightness. */
  luma: readonly number[];
  /** The longest side of the picture that is worked on for showing. */
  showEdge: number;
};

const COLOURS = [0, 1, 2] as const;
const STRIDE = COLOURS.length + 1;
const FULL = 255;

/** Changes RGBA pixels in place. */
export function tidyPixels(data: Uint8ClampedArray, look: Look): void {
  const count = data.length / STRIDE;
  if (count === 0) {
    return;
  }
  const brightness = (at: number) =>
    COLOURS.reduce<number>(
      (sum, c) => sum + (data[at + c] ?? 0) * (look.luma[c] ?? 0),
      0,
    );

  const totals = COLOURS.map(() => 0);
  for (let at = 0; at < data.length; at += STRIDE) {
    for (const c of COLOURS) {
      totals[c] = (totals[c] ?? 0) + (data[at + c] ?? 0);
    }
  }
  const grey = totals.reduce((sum, t) => sum + t, 0) / (COLOURS.length * count);
  const gains = totals.map(
    (t) => 1 + (grey / (t / count || 1) - 1) * look.castRemoval,
  );

  const levels = new Array<number>(FULL + 1).fill(0);
  for (let at = 0; at < data.length; at += STRIDE) {
    for (const c of COLOURS) {
      data[at + c] = (data[at + c] ?? 0) * (gains[c] ?? 1);
    }
    const level = Math.min(FULL, Math.floor(brightness(at)));
    levels[level] = (levels[level] ?? 0) + 1;
  }
  const levelAt = (share: number) => {
    let seen = 0;
    for (let level = 0; level <= FULL; level += 1) {
      seen += levels[level] ?? 0;
      if (seen >= count * share) {
        return level;
      }
    }

    return FULL;
  };
  const darkest = levelAt(look.darkest);
  const lightest = levelAt(look.lightest);
  // A narrow range is widened around its middle, or a plain white wall would turn black.
  const short = Math.max(0, look.minSpread - (lightest - darkest));
  const low = darkest - short / 2;
  const high = lightest + short / 2;

  for (let at = 0; at < data.length; at += STRIDE) {
    for (const c of COLOURS) {
      const stretched = ((data[at + c] ?? 0) - low) / (high - low);
      data[at + c] = Math.min(1, Math.max(0, stretched)) ** look.gamma * FULL;
    }
    const y = brightness(at);
    for (const c of COLOURS) {
      const calm = y + ((data[at + c] ?? 0) - y) * look.saturation;
      data[at + c] =
        look.black +
        (calm / FULL) * (look.white - look.black) +
        (look.warmth[c] ?? 0);
    }
  }
}
