import { samePlaceName } from "../../shared/domain/places";
import { type AddStep, type ChosenPlace, stepToShow } from "../app/addFlow";
import { placeChoices, type Screen } from "../app/browse";
import { isNativeApp } from "../app/nativeApp";
import { requestPersistence } from "../app/persistence";
import { unused } from "../app/suggestions";
import type { App } from "../app/usecases";
import { toStorageError } from "../storage/errors";
import type { Repository } from "../storage/repository";
import { showChips } from "./chips";
import { createDrawing, type Drawing } from "./covers";
import { el } from "./dom";
import { haptics } from "./haptics";
import { icon } from "./icons";
import {
  addTexts,
  appPersistenceMessage,
  browseTexts,
  errorMessage,
  nextLabel,
  persistenceMessage,
  placeNeedsPhotoHint,
  savedMessage,
  saveLabel,
  storageMessage,
  suggestedNames,
} from "./messages";
import { sinkAway } from "./motion";
import { setupPhotoField } from "./photoField";
import { canSave } from "./viewModel";

export type AddNavigation = {
  open: (screen: Screen) => void;
  /** Returns to the first screen. */
  home: () => void;
  /** Says for a moment that something happened. */
  notify: (text: string) => void;
};

export type AddForm = {
  start(): Promise<void>;
  /** Starts over from "where". */
  begin(): void;
  /** Starts over with this place already chosen, going straight to "what". */
  beginAt(name: string, placeId: string): void;
  /** Draws a step that the router opened. */
  show(step: AddStep): void;
};

/** Putting something away: where, then what. `onSaved` runs after a record was saved. */
export function setupAddForm(
  app: App,
  repo: Repository,
  nav: AddNavigation,
  onSaved: () => Promise<void>,
): AddForm {
  const view = el<HTMLElement>("view-add");
  const title = el<HTMLElement>("add-title");
  const whereStep = el<HTMLElement>("step-where");
  const newStep = el<HTMLFormElement>("step-new");
  const whatStep = el<HTMLElement>("step-what");
  const whatForm = el<HTMLFormElement>("add-form");
  const tiles = el<HTMLUListElement>("where-places");
  const placeInput = el<HTMLInputElement>("place-name");
  const placeList = el<HTMLDataListElement>("place-list");
  const placePhotoHint = el<HTMLParagraphElement>("place-photo-hint");
  const nextButton = el<HTMLButtonElement>("next");
  const chosenCover = el<HTMLElement>("chosen-cover");
  const chosenName = el<HTMLElement>("chosen-name");
  const nameInput = el<HTMLInputElement>("item-name");
  const saveButton = el<HTMLButtonElement>("save");
  const saveMoreButton = el<HTMLButtonElement>("save-more");
  const message = el<HTMLParagraphElement>("message");
  const persistStatus = el<HTMLParagraphElement>("persist-status");
  const placeChips = el<HTMLElement>("place-chips");
  showChips(el<HTMLElement>("item-chips"), nameInput, suggestedNames.things);

  /** Offers the usual names that no saved place has yet. */
  async function drawPlaceChips(): Promise<void> {
    const saved = placeChoices(await repo.listPlaces(), []).map((p) => p.name);
    showChips(placeChips, placeInput, unused(suggestedNames.places, saved));
  }

  let chosen: ChosenPlace | undefined;
  let tileDrawing: Drawing | undefined;
  let chosenDrawing: Drawing | undefined;
  let drawTicket = 0;

  function updateButtons(): void {
    const ready = canSave(nameInput.value, chosen?.placeName ?? "");
    saveButton.disabled = !ready;
    saveMoreButton.disabled = !ready;
    nextButton.disabled = placeInput.value.trim() === "";
    saveButton.textContent = saveLabel(ready);
    nextButton.textContent = nextLabel(!nextButton.disabled);
  }

  const placeField = setupPhotoField("place-photo", updateButtons);
  const itemField = setupPhotoField("item-photo", updateButtons);

  async function showPersistence(): Promise<void> {
    const kept = await requestPersistence(navigator.storage);
    persistStatus.textContent = isNativeApp(window)
      ? appPersistenceMessage()
      : persistenceMessage(kept);
  }

  function tile(
    onClick: () => void,
    ...children: (Node | string)[]
  ): HTMLLIElement {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "card-button";
    button.addEventListener("click", onClick);
    // Strings become text nodes, so a name is never read as markup.
    button.append(...children);
    item.append(button);

    return item;
  }

  function line(tag: "strong" | "span", className: string, value: string) {
    const made = document.createElement(tag);
    made.className = className;
    made.textContent = value;

    return made;
  }

  function shotCover(): HTMLElement {
    const cover = document.createElement("span");
    cover.className = "cover new";
    cover.append(icon("camera"));

    return cover;
  }

  /** The tile for a new place, then one tile for each saved place. */
  async function drawWhere(): Promise<void> {
    const ticket = ++drawTicket;
    const drawing = createDrawing(repo);
    const [places, records] = await Promise.all([
      repo.listPlaces(),
      repo.listRecords(),
    ]);
    const rows = [
      tile(
        () => {
          placeInput.value = "";
          placeField.clear();
          void refreshPlaceHint();
          updateButtons();
          nav.open({ screen: "add", step: "new" });
          // In the same tap, so the phone lets the camera open. Without one the form stays.
          const camera = el<HTMLButtonElement>("place-photo-camera");
          if (!camera.hidden) {
            camera.click();
          }
        },
        shotCover(),
        line("strong", "", addTexts.newPlaceShot),
      ),
    ];
    for (const place of placeChoices(places, records)) {
      rows.push(
        tile(
          () => choosePlace(place.name, place.id),
          await drawing.cover(place.photoId, place.name),
          line("strong", "", place.name),
          line("span", "sub", browseTexts.count(place.count)),
        ),
      );
    }
    if (ticket !== drawTicket) {
      drawing.release();
      return;
    }
    tileDrawing?.release();
    tileDrawing = drawing;
    tiles.replaceChildren(...rows);
    placeList.replaceChildren(
      ...places.map((p) => {
        const option = document.createElement("option");
        option.value = p.name;
        return option;
      }),
    );
  }

  /** The chosen place, with its saved photo or the one just taken for it. */
  async function drawChosen(): Promise<void> {
    const name = chosen?.placeName ?? "";
    chosenName.textContent = name;
    const drawing = createDrawing(repo);
    const places = await repo.listPlaces();
    const saved = placeChoices(places, []).find((p) =>
      chosen?.placeId === undefined
        ? samePlaceName(p.name, name)
        : p.id === chosen.placeId,
    );
    const taken = saved ? undefined : placeField.value();
    let picture: Node | string = Array.from(name)[0] ?? "";
    if (saved?.photoId !== undefined) {
      picture = (await drawing.image(saved.photoId, name)) ?? picture;
    } else if (taken) {
      const img = document.createElement("img");
      const url = URL.createObjectURL(
        new Blob([taken.data], { type: taken.mime }),
      );
      img.onload = () => URL.revokeObjectURL(url);
      img.alt = "";
      img.src = url;
      picture = img;
    }
    if (chosen?.placeName !== name) {
      drawing.release();
      return;
    }
    chosenDrawing?.release();
    chosenDrawing = drawing;
    chosenCover.replaceChildren(picture);
  }

  let hintTicket = 0;
  async function refreshPlaceHint(): Promise<void> {
    const ticket = ++hintTicket;
    const typed = placeInput.value;
    const exists = typed.trim() !== "" && (await app.placeExists(typed));
    if (ticket === hintTicket) {
      placePhotoHint.textContent = exists
        ? addTexts.exists
        : placeNeedsPhotoHint(typed.trim() !== "");
    }
  }

  function clearThing(): void {
    nameInput.value = "";
    itemField.clear();
    message.textContent = "";
  }

  function show(asked: AddStep): void {
    view.style.visibility = "";
    const step = stepToShow(asked, chosen);
    title.textContent = addTexts.title[step];
    // The first step closes; the later ones go back a step.
    el<HTMLButtonElement>("add-back").classList.toggle(
      "closes",
      step === "where",
    );
    whereStep.hidden = step !== "where";
    newStep.hidden = step !== "new";
    whatStep.hidden = step !== "what";
    if (step === "new") {
      void drawPlaceChips();
    }
    if (step === "where") {
      void drawWhere();
    } else if (step === "what") {
      void drawChosen();
    }
    updateButtons();
  }

  /** Chooses the place. What was typed for the thing stays. */
  function choosePlace(name: string, placeId?: string): void {
    chosen = { placeName: name, ...(placeId !== undefined && { placeId }) };
    nav.open({ screen: "add", step: "what" });
  }

  /** Drops what an abandoned try left behind. */
  function reset(): void {
    chosen = undefined;
    clearThing();
    placeInput.value = "";
    placeField.clear();
  }

  function begin(): void {
    reset();
    nav.open({ screen: "add", step: "where" });
  }

  function beginAt(name: string, placeId: string): void {
    reset();
    choosePlace(name, placeId);
  }

  placeInput.addEventListener("input", () => {
    updateButtons();
    void refreshPlaceHint();
  });
  // The "saved" note belongs to the last save; starting the next one clears it.
  nameInput.addEventListener("input", () => {
    message.textContent = "";
    updateButtons();
  });
  newStep.addEventListener("submit", (event) => {
    event.preventDefault();
    if (placeInput.value.trim() !== "") {
      choosePlace(placeInput.value.trim());
    }
  });
  el<HTMLButtonElement>("chosen-change").addEventListener("click", () =>
    nav.open({ screen: "add", step: "where" }),
  );

  /** Saves the thing. With `again`, the place stays chosen for the next one. */
  async function save(again: boolean): Promise<void> {
    const placeName = chosen?.placeName ?? "";
    const placeId = chosen?.placeId;
    saveButton.disabled = true;
    saveMoreButton.disabled = true;
    try {
      const placePhoto = placeField.value();
      const itemPhoto = itemField.value();
      const result = await app.addRecord({
        name: nameInput.value,
        placeName,
        ...(placeId !== undefined && { placeId }),
        ...(placePhoto && { placePhoto }),
        ...(itemPhoto && { itemPhoto }),
      });
      if (!result.ok) {
        message.textContent = errorMessage(result.error);
        return;
      }
      haptics.success();
      clearThing();
      // The place is saved now, with its photo.
      placeField.clear();
      const note = savedMessage(result.value.name);
      // The next one goes to the very place this one did.
      chosen = { placeName, placeId: result.value.placeId };
      if (again) {
        message.textContent = note;
        void drawChosen();
        await onSaved();
      } else {
        chosen = undefined;
        // The first screen is drawn with the new thing before it comes into view.
        await onSaved();
        await sinkAway(view);
        // Leaving takes a moment more; it must not flash back meanwhile.
        view.style.visibility = "hidden";
        nav.home();
        nav.notify(note);
      }
      await showPersistence();
    } catch (err) {
      message.textContent = storageMessage(toStorageError(err).kind);
    } finally {
      updateButtons();
    }
  }

  whatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void save(false);
  });
  saveMoreButton.addEventListener("click", () => void save(true));

  return { start: showPersistence, begin, beginAt, show };
}
