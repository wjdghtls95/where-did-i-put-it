import type { PhotoInput } from "../../shared/domain/photos";
import { cameraAvailable, takePhoto } from "./cameraOverlay";
import { photoFromFile } from "./image";
import { cameraMessage, imageErrorMessage } from "./viewModel";

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`missing element #${id}`);
  }
  return found as T;
}

export type PhotoField = {
  value(): PhotoInput | undefined;
  clear(): void;
};

/**
 * One photo input: take a photo with the camera or pick one, show a preview, allow removing it.
 * Elements are found by id: `<prefix>-camera`, `-file`, `-preview`, `-clear`, `-message`.
 */
export function setupPhotoField(
  prefix: string,
  onChange: () => void,
): PhotoField {
  const cameraButton = el<HTMLButtonElement>(`${prefix}-camera`);
  const fileInput = el<HTMLInputElement>(`${prefix}-file`);
  const preview = el<HTMLImageElement>(`${prefix}-preview`);
  const clearButton = el<HTMLButtonElement>(`${prefix}-clear`);
  const message = el<HTMLParagraphElement>(`${prefix}-message`);

  let current: PhotoInput | undefined;
  let previewUrl: string | undefined;

  function show(photo: PhotoInput | undefined): void {
    current = photo;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = undefined;
    }
    preview.hidden = !photo;
    clearButton.hidden = !photo;
    if (photo) {
      previewUrl = URL.createObjectURL(
        new Blob([photo.data], { type: photo.mime }),
      );
      preview.src = previewUrl;
    } else {
      preview.removeAttribute("src");
    }
    onChange();
  }

  if (cameraAvailable()) {
    cameraButton.onclick = async () => {
      message.textContent = "";
      const result = await takePhoto();
      if (!result.ok) {
        message.textContent =
          result.error === "CAPTURE_FAILED"
            ? imageErrorMessage("READ_FAILED")
            : cameraMessage(result.error);
        return;
      }
      if (result.value) {
        show(result.value);
      }
    };
  } else {
    // The camera only works on https pages. The file picker below still works.
    cameraButton.hidden = true;
  }

  fileInput.onchange = async () => {
    message.textContent = "";
    const file = fileInput.files?.[0];
    // Reset, so choosing the same file again still triggers a change.
    fileInput.value = "";
    if (!file) {
      return;
    }
    const result = await photoFromFile(file);
    if (!result.ok) {
      message.textContent = imageErrorMessage(result.error);
      return;
    }
    show(result.value);
  };

  clearButton.onclick = () => {
    message.textContent = "";
    show(undefined);
  };

  return {
    value: () => current,
    clear: () => show(undefined),
  };
}
