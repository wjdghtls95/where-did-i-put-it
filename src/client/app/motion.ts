export type Box = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * How to place and shrink the large box (from its own top left corner) so that it lies exactly on
 * the small one. Nothing when either has no size, and then there is nothing to grow from.
 */
export function zoomFrom(
  small: Box,
  large: Box,
): { x: number; y: number; scaleX: number; scaleY: number } | undefined {
  if (!(small.width && small.height && large.width && large.height)) {
    return undefined;
  }

  return {
    x: small.left - large.left,
    y: small.top - large.top,
    scaleX: small.width / large.width,
    scaleY: small.height / large.height,
  };
}

export type Timing = { duration: number; easing: string };
export type Movable = {
  animate(frames: Keyframe[], timing: Timing): { finished: Promise<unknown> };
};

/**
 * Plays a movement and answers when it is over. It always answers: at once when less motion is
 * asked for or it cannot play, and after twice its length when its end is never reported.
 */
export async function play(
  target: Movable,
  frames: Keyframe[],
  timing: Timing,
  reduced: boolean,
): Promise<void> {
  if (reduced) {
    return;
  }
  let limit: ReturnType<typeof setTimeout> | undefined;
  try {
    const { finished } = target.animate(frames, timing);
    await Promise.race([
      finished,
      new Promise((resolve) => {
        limit = setTimeout(resolve, timing.duration + timing.duration);
      }),
    ]);
  } catch {
    // The screen changes without the movement.
  } finally {
    clearTimeout(limit);
  }
}
