export type HapticEngine = {
  tap(): Promise<void>;
  success(): Promise<void>;
};

export type Haptics = { tap(): void; success(): void };

/**
 * The small tap felt in the hand. Only the app asks for it; a browser is left alone. It is only a
 * nicety, so a phone that cannot do it changes nothing.
 */
export function createHaptics(native: boolean, engine: HapticEngine): Haptics {
  const feel = (play: () => Promise<void>) => {
    if (native) {
      play().catch(() => {});
    }
  };

  return {
    tap: () => feel(engine.tap),
    success: () => feel(engine.success),
  };
}
