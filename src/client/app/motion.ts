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
