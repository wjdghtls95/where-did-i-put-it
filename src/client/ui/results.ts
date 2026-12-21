import type { App } from "../app/usecases";
import type { Repository } from "../storage/repository";
import { el } from "./dom";
import { photoAlt } from "./messages";
import {
  type PlaceResultItem,
  photoState,
  placeResultsView,
  type ResultItem,
  resultsView,
  type SearchMode,
} from "./viewModel";

export type Results = {
  /** Draws the results of a search. A newer call replaces an older one that is still loading photos. */
  show(mode: SearchMode, query: string): Promise<void>;
};

/** The results area: a list of cards with photos, or a message when there is nothing to list. */
export function createResults(app: App, repo: Repository): Results {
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

  /** A card is made of what is present; absent parts are left out. */
  function card(...parts: (HTMLElement | undefined)[]): HTMLLIElement {
    const li = document.createElement("li");
    li.append(
      ...parts.filter((part): part is HTMLElement => part !== undefined),
    );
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
          await photoElement(
            item.placePhotoId,
            photoAlt(item.placeLabel),
            "place-photo",
            urls,
          ),
          text("strong", "", item.title),
          text("span", "place", item.placeLabel),
          await photoElement(
            item.itemPhotoId,
            photoAlt(item.title),
            "item-photo",
            urls,
          ),
        ),
      );
    }
    return rows;
  }

  /** Searching by place: the place photo and name, then what was put there. */
  async function placeRows(items: PlaceResultItem[], urls: string[]) {
    const rows: HTMLLIElement[] = [];
    for (const item of items) {
      rows.push(
        card(
          await photoElement(
            item.photoId,
            photoAlt(item.name),
            "place-photo",
            urls,
          ),
          text("strong", "", item.name),
          text("span", "place", item.note ?? item.itemTitles.join(", ")),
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
