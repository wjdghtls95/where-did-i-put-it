import { createIdGenerator } from "../app/ids";
import { createApp } from "../app/usecases";
import { toStorageError } from "../storage/errors";
import { createIndexedDbRepository } from "../storage/indexeddb";
import {
  canSave,
  errorMessage,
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
const saveButton = el<HTMLButtonElement>("save");
const form = el<HTMLFormElement>("add-form");
const message = el<HTMLParagraphElement>("message");
const queryInput = el<HTMLInputElement>("query");
const resultsMessage = el<HTMLParagraphElement>("results-message");
const resultsList = el<HTMLUListElement>("results");

function updateSaveButton(): void {
  saveButton.disabled = !canSave(nameInput.value, placeInput.value);
}

async function start(): Promise<void> {
  let app: ReturnType<typeof createApp>;
  try {
    const repo = await createIndexedDbRepository("where-did-i-put-it");
    app = createApp(repo, {
      newId: createIdGenerator(crypto),
      now: () => Date.now(),
    });
  } catch (err) {
    message.textContent = storageMessage(toStorageError(err).kind);
    return;
  }

  async function refresh(): Promise<void> {
    const [shown, all] = await Promise.all([
      app.search(queryInput.value),
      app.search(""),
    ]);
    const view = resultsView(shown, all.length);
    resultsList.replaceChildren();
    if (view.kind === "list") {
      resultsMessage.textContent = "";
      for (const item of view.items) {
        // textContent only: names typed by the user are never treated as HTML.
        const li = document.createElement("li");
        const title = document.createElement("strong");
        title.textContent = item.title;
        const place = document.createElement("span");
        place.className = "place";
        place.textContent = item.placeLabel;
        li.append(title, place);
        resultsList.append(li);
      }
    } else {
      resultsMessage.textContent = view.message;
    }
  }

  nameInput.addEventListener("input", updateSaveButton);
  placeInput.addEventListener("input", updateSaveButton);
  queryInput.addEventListener("input", () => void refresh());

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    saveButton.disabled = true;
    try {
      const result = await app.addRecord({
        name: nameInput.value,
        placeName: placeInput.value,
      });
      if (!result.ok) {
        message.textContent = errorMessage(result.error);
        return;
      }
      // Keep the place: several things are often put in the same place in a row.
      nameInput.value = "";
      message.textContent = `저장했어요: ${result.value.name}`;
      await refresh();
    } catch (err) {
      message.textContent = storageMessage(toStorageError(err).kind);
    } finally {
      updateSaveButton();
    }
  });

  await refresh();
}

void start();
