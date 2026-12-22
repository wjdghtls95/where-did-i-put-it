import type { App } from "../app/usecases";
import { toStorageError } from "../storage/errors";
import { photoFromFile } from "./image";
import { imageErrorMessage, storageMessage } from "./messages";

/**
 * One hidden file chooser that stays on the page. It is on the page (not made and dropped each time)
 * because iOS Safari can discard a chooser that is not on the page before it reports the choice.
 */
function chooser(): HTMLInputElement {
  const existing = document.getElementById("place-photo-picker");
  if (existing instanceof HTMLInputElement) {
    return existing;
  }
  const input = document.createElement("input");
  input.id = "place-photo-picker";
  input.type = "file";
  input.accept = "image/*";
  input.hidden = true;
  document.body.append(input);
  return input;
}

/**
 * Lets the user choose a picture for a place that has none, saves it, and then calls `done`.
 * The chooser is opened from the tap that asked for it, which iOS requires.
 * A problem is shown with `alert`, because there is no form on a result card to show it in.
 */
export function pickPlacePhoto(
  app: App,
  placeId: string,
  done: () => Promise<void>,
): void {
  const input = chooser();
  input.onchange = async () => {
    const file = input.files?.[0];
    // Reset, so choosing the same picture again still counts as a change.
    input.value = "";
    if (!file) {
      return;
    }
    const photo = await photoFromFile(file);
    if (!photo.ok) {
      window.alert(imageErrorMessage(photo.error));
      return;
    }
    try {
      const saved = await app.setPlacePhoto(placeId, photo.value);
      if (!saved.ok) {
        window.alert(storageMessage("UNKNOWN"));
        return;
      }
      await done();
    } catch (err) {
      window.alert(storageMessage(toStorageError(err).kind));
    }
  };
  input.click();
}
