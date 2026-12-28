import { requestPersistence } from "../app/persistence";
import type { App } from "../app/usecases";
import { clientConfig } from "../config";
import { toStorageError } from "../storage/errors";
import type { Repository } from "../storage/repository";
import { el } from "./dom";
import {
  errorMessage,
  persistenceMessage,
  placeNeedsPhotoHint,
  savedMessage,
  storageMessage,
} from "./messages";
import { setupPhotoField } from "./photoField";
import { canSave } from "./viewModel";

/** The "put an item" form: name, place, photos, save. `onSaved` runs after a record was saved. */
export function setupAddForm(
  app: App,
  repo: Repository,
  onSaved: () => Promise<void>,
): { start(): Promise<void>; choosePlace(name: string): void } {
  const form = el<HTMLFormElement>("add-form");
  const nameInput = el<HTMLInputElement>("item-name");
  const placeInput = el<HTMLInputElement>("place-name");
  const placeList = el<HTMLDataListElement>("place-list");
  const placePhotoSection = el<HTMLFieldSetElement>("place-photo-field");
  const placePhotoHint = el<HTMLParagraphElement>("place-photo-hint");
  const saveButton = el<HTMLButtonElement>("save");
  const message = el<HTMLParagraphElement>("message");
  const persistStatus = el<HTMLParagraphElement>("persist-status");
  const recentPlaces = el<HTMLDivElement>("recent-places");

  /** True when the typed place is not saved yet, so it needs a photo. */
  let needsPlacePhoto = false;

  function updateSaveButton(): void {
    saveButton.disabled = !canSave(nameInput.value, placeInput.value);
  }

  const placeField = setupPhotoField("place-photo", updateSaveButton);
  const itemField = setupPhotoField("item-photo", updateSaveButton);

  async function showPersistence(): Promise<void> {
    persistStatus.textContent = persistenceMessage(
      await requestPersistence(navigator.storage),
    );
  }

  /** Offers the names of places that are already saved while typing. */
  async function refreshPlaceSuggestions(): Promise<void> {
    const places = await repo.listPlaces();
    placeList.replaceChildren(
      ...places.map((p) => {
        const option = document.createElement("option");
        option.value = p.name;
        return option;
      }),
    );
  }

  /** Shows the places used lately as buttons; pressing one fills in the place. */
  async function refreshRecentPlaces(): Promise<void> {
    const recent = await app.recentPlaces(clientConfig.ui.recentPlaceCount);
    recentPlaces.replaceChildren(
      ...recent.map((place) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.textContent = place.name;
        chip.addEventListener("click", () => choosePlace(place.name));
        return chip;
      }),
    );
    recentPlaces.hidden = recent.length === 0;
  }

  let placeTicket = 0;
  async function refreshPlaceState(): Promise<void> {
    const ticket = ++placeTicket;
    const typed = placeInput.value;
    const filled = typed.trim() !== "";
    const exists = filled && (await app.placeExists(typed));
    if (ticket !== placeTicket) {
      return;
    }
    needsPlacePhoto = filled && !exists;
    placePhotoSection.hidden = !needsPlacePhoto;
    placePhotoHint.textContent = placeNeedsPhotoHint(needsPlacePhoto);
    updateSaveButton();
  }

  // The "saved" note belongs to the last save; starting the next one clears it.
  nameInput.addEventListener("input", () => {
    message.textContent = "";
    updateSaveButton();
  });
  placeInput.addEventListener("input", () => {
    message.textContent = "";
    updateSaveButton();
    void refreshPlaceState();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    saveButton.disabled = true;
    try {
      const placePhoto = placeField.value();
      const itemPhoto = itemField.value();
      const result = await app.addRecord({
        name: nameInput.value,
        placeName: placeInput.value,
        ...(placePhoto && { placePhoto }),
        ...(itemPhoto && { itemPhoto }),
      });
      if (!result.ok) {
        message.textContent = errorMessage(result.error);
        return;
      }
      // Keep the place name: several things are often put in the same place in a row.
      nameInput.value = "";
      itemField.clear();
      placeField.clear();
      message.textContent = savedMessage(result.value.name);
      await refreshPlaceState();
      await refreshPlaceSuggestions();
      await refreshRecentPlaces();
      await onSaved();
      await showPersistence();
    } catch (err) {
      message.textContent = storageMessage(toStorageError(err).kind);
    } finally {
      updateSaveButton();
    }
  });

  /** Fills in the place, as if it had been typed. */
  function choosePlace(name: string): void {
    placeInput.value = name;
    placeInput.dispatchEvent(new Event("input"));
  }

  return {
    choosePlace,
    async start() {
      await refreshPlaceSuggestions();
      await refreshRecentPlaces();
      await showPersistence();
    },
  };
}
