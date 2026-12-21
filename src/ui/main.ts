import { createIdGenerator } from "../app/ids";
import { requestPersistence } from "../app/persistence";
import { createApp } from "../app/usecases";
import { toStorageError } from "../storage/errors";
import { createIndexedDbRepository } from "../storage/indexeddb";
import type { Repository } from "../storage/repository";
import { setupPhotoField } from "./photoField";
import {
  canSave,
  errorMessage,
  persistenceMessage,
  photoState,
  resultsView,
  storageMessage,
} from "./viewModel";

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`missing element #${id}`);
  }
  return found as T;
}

const nameInput = el<HTMLInputElement>("item-name");
const placeInput = el<HTMLInputElement>("place-name");
const placeList = el<HTMLDataListElement>("place-list");
const placePhotoSection = el<HTMLFieldSetElement>("place-photo-field");
const placePhotoHint = el<HTMLParagraphElement>("place-photo-hint");
const saveButton = el<HTMLButtonElement>("save");
const form = el<HTMLFormElement>("add-form");
const message = el<HTMLParagraphElement>("message");
const persistStatus = el<HTMLParagraphElement>("persist-status");
const queryInput = el<HTMLInputElement>("query");
const resultsMessage = el<HTMLParagraphElement>("results-message");
const resultsList = el<HTMLUListElement>("results");

/** True when the typed place is not saved yet, so it needs a photo. */
let needsPlacePhoto = false;

function updateSaveButton(): void {
  saveButton.disabled = !canSave(nameInput.value, placeInput.value, {
    needsPlacePhoto,
    hasPlacePhoto: placeField.value() !== undefined,
  });
}

const placeField = setupPhotoField("place-photo", updateSaveButton);
const itemField = setupPhotoField("item-photo", updateSaveButton);

async function showPersistence(): Promise<void> {
  persistStatus.textContent = persistenceMessage(
    await requestPersistence(navigator.storage),
  );
}

async function start(): Promise<void> {
  let repo: Repository;
  let app: ReturnType<typeof createApp>;
  try {
    repo = await createIndexedDbRepository("where-did-i-put-it");
    app = createApp(repo, {
      newId: createIdGenerator(crypto),
      now: () => Date.now(),
    });
  } catch (err) {
    message.textContent = storageMessage(toStorageError(err).kind);
    return;
  }

  // Photos in the results are shown through temporary addresses; free them when the list is drawn again.
  let shownUrls: string[] = [];
  let drawTicket = 0;

  async function photoElement(
    photoId: string | undefined,
    alt: string,
    className: string,
    urls: string[],
  ): Promise<HTMLElement | undefined> {
    const photo = photoId ? await repo.getPhoto(photoId) : undefined;
    const state = photoState(photoId, photo);
    if (state.kind === "none") {
      return undefined;
    }
    if (state.kind === "ready" && photo) {
      const url = URL.createObjectURL(
        new Blob([photo.data], { type: photo.mime }),
      );
      urls.push(url);
      const img = document.createElement("img");
      img.className = className;
      img.alt = alt;
      img.src = url;
      return img;
    }
    const note = document.createElement("span");
    note.className = "no-photo";
    note.textContent = state.kind === "missing" ? state.message : "";
    return note;
  }

  async function refresh(): Promise<void> {
    const ticket = ++drawTicket;
    const [shown, all, places] = await Promise.all([
      app.search(queryInput.value),
      app.search(""),
      repo.listPlaces(),
    ]);
    const view = resultsView(shown, all.length);

    const rows: HTMLLIElement[] = [];
    const drawnUrls: string[] = [];
    if (view.kind === "list") {
      for (const item of view.items) {
        // textContent only: names typed by the user are never treated as HTML.
        const li = document.createElement("li");
        const placePhoto = await photoElement(
          item.placePhotoId,
          `${item.placeLabel} 사진`,
          "place-photo",
          drawnUrls,
        );
        const title = document.createElement("strong");
        title.textContent = item.title;
        const place = document.createElement("span");
        place.className = "place";
        place.textContent = item.placeLabel;
        const itemPhoto = await photoElement(
          item.itemPhotoId,
          `${item.title} 사진`,
          "item-photo",
          drawnUrls,
        );
        li.append(
          ...[placePhoto, title, place, itemPhoto].filter(
            (node): node is HTMLElement => node !== undefined,
          ),
        );
        rows.push(li);
      }
    }
    if (ticket !== drawTicket) {
      // A newer draw started while photos were loading; drop this one.
      for (const url of drawnUrls) {
        URL.revokeObjectURL(url);
      }
      return;
    }
    for (const url of shownUrls) {
      URL.revokeObjectURL(url);
    }
    shownUrls = drawnUrls;
    resultsList.replaceChildren(...rows);
    resultsMessage.textContent = view.kind === "list" ? "" : view.message;
    placeList.replaceChildren(
      ...places.map((p) => {
        const option = document.createElement("option");
        option.value = p.name;
        return option;
      }),
    );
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
    placePhotoHint.textContent = needsPlacePhoto
      ? "처음 쓰는 장소예요. 장소 사진을 넣어 주세요."
      : "";
    updateSaveButton();
  }

  nameInput.addEventListener("input", updateSaveButton);
  placeInput.addEventListener("input", () => {
    updateSaveButton();
    void refreshPlaceState();
  });
  queryInput.addEventListener("input", () => void refresh());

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
      message.textContent = `저장했어요: ${result.value.name}`;
      await refreshPlaceState();
      await refresh();
      await showPersistence();
    } catch (err) {
      message.textContent = storageMessage(toStorageError(err).kind);
    } finally {
      updateSaveButton();
    }
  });

  await refresh();
  await showPersistence();
}

void start();
