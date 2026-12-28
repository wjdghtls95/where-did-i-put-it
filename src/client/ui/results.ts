import type { DeleteOutcome } from "../app/deleteFlow";
import type { App } from "../app/usecases";
import type { Repository } from "../storage/repository";
import { el } from "./dom";
import { deleteTexts, photoAlt, texts } from "./messages";
import {
  type PlaceResultItem,
  photoState,
  placeResultsView,
  type ResultItem,
  resultsView,
  type SearchMode,
} from "./viewModel";

/** What a card can ask the rest of the app to do. */
export type ResultActions = {
  /** Opens a photo at full size. */
  openPhoto: (photo: { src: string; title: string; subtitle: string }) => void;
  /** Lets the user choose a photo for a place that has none, then redraws. */
  addPlacePhoto: (placeId: string) => void;
  /** Deletes an item and redraws. Says whether it was deleted and whether the list was drawn again. */
  deleteItem: (recordId: string) => Promise<DeleteOutcome>;
};

export type Results = {
  /** Draws the results of a search. A newer call replaces an older one that is still loading photos. */
  show(mode: SearchMode, query: string): Promise<void>;
};

/** The results area: a list of cards with photos, or a message when there is nothing to list. */
export function createResults(
  app: App,
  repo: Repository,
  actions: ResultActions = {
    openPhoto: () => undefined,
    addPlacePhoto: () => undefined,
    deleteItem: async () => "not-deleted",
  },
): Results {
  const list = el<HTMLUListElement>("results");
  const message = el<HTMLParagraphElement>("results-message");

  // Photos are shown through temporary addresses; they are freed when the list is drawn again.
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

  /**
   * The "delete" button of an item card and the question it opens ("delete X? keep / delete").
   * Nothing is deleted by the first tap. The card itself opens a photo, so these taps stop there.
   */
  function deleteControls(recordId: string, title: string): HTMLElement[] {
    const words = deleteTexts(title);

    const open = document.createElement("button");
    open.type = "button";
    open.className = "secondary small delete-item";
    open.textContent = words.label;

    const ask = document.createElement("div");
    ask.className = "delete-ask";
    ask.hidden = true;

    const question = document.createElement("p");
    question.textContent = words.ask;

    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "secondary small danger";
    confirm.textContent = words.confirm;

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "secondary small";
    cancel.textContent = words.cancel;

    const failed = document.createElement("p");
    failed.className = "delete-error";
    failed.setAttribute("role", "status");

    const buttons = document.createElement("div");
    buttons.className = "delete-buttons";
    buttons.append(confirm, cancel);
    ask.append(question, buttons);

    const stop = (handler: () => void | Promise<void>) => (event: Event) => {
      event.stopPropagation();
      void handler();
    };

    open.addEventListener(
      "click",
      stop(() => {
        failed.textContent = "";
        ask.hidden = false;
        open.hidden = true;
      }),
    );
    cancel.addEventListener(
      "click",
      stop(() => {
        ask.hidden = true;
        open.hidden = false;
      }),
    );
    confirm.addEventListener(
      "click",
      stop(async () => {
        confirm.disabled = true;
        cancel.disabled = true;

        let outcome: DeleteOutcome = "not-deleted";

        try {
          outcome = await actions.deleteItem(recordId);
        } catch {
          // Treated as "not deleted": the buttons come back and the card says it did not work.
        }

        if (outcome === "deleted") {
          // The list is drawn again without this card.
          return;
        }

        if (outcome === "deleted-not-redrawn") {
          // It is deleted but the list could not be drawn again: say so, and leave no buttons.
          ask.hidden = true;
          failed.textContent = words.deletedNotRedrawn;
          return;
        }

        confirm.disabled = false;
        cancel.disabled = false;
        failed.textContent = words.failed;
      }),
    );

    return [open, ask, failed];
  }

  /**
   * One result: a thumbnail (the place photo, with the item photo on its corner) and the text.
   * Tapping it opens the place photo at full size.
   */
  function card(
    thumb: (HTMLElement | undefined)[],
    info: HTMLElement[],
    open: { title: string; subtitle: string },
    noPhoto?: { placeId: string; label: string },
    removable?: { recordId: string; title: string },
  ): HTMLLIElement {
    const li = document.createElement("li");
    const thumbBox = document.createElement("div");
    thumbBox.className = "thumb";
    thumbBox.append(
      ...thumb.filter((part): part is HTMLElement => part !== undefined),
    );
    const infoBox = document.createElement("div");
    infoBox.className = "info";
    infoBox.append(...info);
    if (noPhoto) {
      // A tile with the first letter stands in for the photo, and a button adds the real one.
      const tile = document.createElement("span");
      tile.className = "no-photo";
      tile.textContent = Array.from(noPhoto.label)[0] ?? "";
      thumbBox.prepend(tile);
      const add = document.createElement("button");
      add.type = "button";
      add.className = "secondary small add-photo";
      add.textContent = texts.addPhoto;
      add.addEventListener("click", (event) => {
        // The card itself opens a photo; this button must not.
        event.stopPropagation();
        actions.addPlacePhoto(noPhoto.placeId);
      });
      infoBox.append(add);
    }
    if (removable) {
      infoBox.append(...deleteControls(removable.recordId, removable.title));
    }
    li.append(thumbBox, infoBox);
    li.addEventListener("click", () => {
      const big = thumbBox.querySelector<HTMLImageElement>("img.place-photo");
      if (big) {
        actions.openPhoto({ src: big.src, ...open });
      }
    });
    return li;
  }

  // textContent only: names typed by the user are never treated as HTML.
  function text(tag: "strong" | "span", className: string, value: string) {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = value;
    return node;
  }

  /** Searching by item: the place photo, the item name, where it is, and the item photo. */
  async function itemRows(items: ResultItem[], urls: string[]) {
    const rows: HTMLLIElement[] = [];
    for (const item of items) {
      rows.push(
        card(
          [
            await photoElement(
              item.placePhotoId,
              photoAlt(item.placeLabel),
              "place-photo",
              urls,
            ),
            await photoElement(
              item.itemPhotoId,
              photoAlt(item.title),
              "item-photo",
              urls,
            ),
          ],
          [
            text("strong", "", item.title),
            text("span", "place", item.placeLabel),
          ],
          { title: item.title, subtitle: item.placeLabel },
          item.placeId !== undefined && item.placePhotoId === undefined
            ? { placeId: item.placeId, label: item.placeLabel }
            : undefined,
          { recordId: item.id, title: item.title },
        ),
      );
    }
    return rows;
  }

  /** Searching by place: the place photo and name, then what was put there. */
  async function placeRows(items: PlaceResultItem[], urls: string[]) {
    const rows: HTMLLIElement[] = [];
    for (const item of items) {
      const detail = item.note ?? item.itemTitles.join(", ");
      rows.push(
        card(
          [
            await photoElement(
              item.photoId,
              photoAlt(item.name),
              "place-photo",
              urls,
            ),
          ],
          [text("strong", "", item.name), text("span", "place", detail)],
          { title: item.name, subtitle: detail },
          item.photoId === undefined
            ? { placeId: item.id, label: item.name }
            : undefined,
        ),
      );
    }
    return rows;
  }

  async function build(
    mode: SearchMode,
    query: string,
    urls: string[],
  ): Promise<{ rows: HTMLLIElement[]; emptyMessage: string }> {
    if (mode === "place") {
      const [found, places] = await Promise.all([
        app.searchPlaces(query),
        repo.listPlaces(),
      ]);
      const view = placeResultsView(found, places.length);
      return view.kind === "list"
        ? { rows: await placeRows(view.items, urls), emptyMessage: "" }
        : { rows: [], emptyMessage: view.message };
    }
    const [shown, all] = await Promise.all([app.search(query), app.search("")]);
    const view = resultsView(shown, all.length);
    return view.kind === "list"
      ? { rows: await itemRows(view.items, urls), emptyMessage: "" }
      : { rows: [], emptyMessage: view.message };
  }

  return {
    async show(mode, query) {
      const ticket = ++drawTicket;
      const drawnUrls: string[] = [];
      const { rows, emptyMessage } = await build(mode, query, drawnUrls);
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
      list.replaceChildren(...rows);
      message.textContent = emptyMessage;
    },
  };
}
