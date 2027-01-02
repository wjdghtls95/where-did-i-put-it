import { tidyPixels } from "../app/tidy";
import { clientConfig } from "../config";

/**
 * A copy of a loaded picture with its light and colour evened out, for showing. Nothing when the
 * browser cannot make one: the picture is then shown as it is.
 */
export async function tidyImage(
  source: HTMLImageElement,
): Promise<Blob | undefined> {
  const { look } = clientConfig;
  const scale = Math.min(
    1,
    look.showEdge / Math.max(source.naturalWidth, source.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.naturalWidth * scale);
  canvas.height = Math.round(source.naturalHeight * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context || canvas.width === 0 || canvas.height === 0) {
    return undefined;
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  tidyPixels(pixels.data, look);
  context.putImageData(pixels, 0, 0);

  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob ?? undefined), "image/jpeg"),
  );
}
