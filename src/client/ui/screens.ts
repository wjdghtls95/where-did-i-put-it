import {
  backdropPhotoId,
  homeView,
  type ItemCard,
  itemView,
  moveChoices,
  overflow,
  type PlaceCard,
  placeChoices,
  placeView,
  type Screen,
  savedCounts,
} from "../app/browse";
import { clientConfig } from "../config";
import type { Repository } from "../storage/repository";
import { showBackdrop } from "./backdrop";
import { createDrawing, type Drawing } from "./covers";
import { button, el, node } from "./dom";
import { icon } from "./icons";
import { createItemControls, type ItemActions } from "./itemControls";
import { setupLightbox } from "./lightbox";
import { browseTexts, savedOn, shortDate, texts } from "./messages";
import { rememberCard, zoomIn } from "./zoom";

/** What a screen can ask the rest of the app to do. */
export type ScreenActions = {
  /** Lets the user choose a photo for a place that has none, then redraws. */
  addPlacePhoto: (placeId: string) => void;
} & ItemActions;

export type Navigation = {
  open: (screen: Screen) => void;
  back: () => void;
  /** Opens the form for putting something away, with this place filled in. */
  putInto: (placeName: string, placeId: string) => void;
};

export type Screens = {
  /** Draws a screen. A newer call replaces an older one that is still loading photos. */
  show(screen: Screen): void;
  /** Draws the open screen again, after something was saved, changed or removed. */
  refresh(): Promise<void>;
};

/** The "back" arrow of a screen that has its picture at the top. */
function backButton(onClick: () => void): HTMLButtonElement {
  const svg = document.querySelector(".screen-head .back svg");
  const made = button("round back", onClick, svg?.cloneNode(true) ?? "‹");
  made.setAttribute("aria-label", browseTexts.back);

  return made;
}

/** The first screen, and the screen of one thing or one place. */
export function createScreens(
  repo: Repository,
  actions: ScreenActions,
  nav: Navigation,
): Screens {
  const lightbox = setupLightbox();
  const query = el<HTMLInputElement>("query");
  const emptyHome = el<HTMLElement>("empty-home");
  const browse = el<HTMLElement>("browse");
  const homeMeta = el<HTMLElement>("home-meta");
  const backdrop = el<HTMLElement>("backdrop");
  const places = el<HTMLUListElement>("places");
  const recentSection = el<HTMLElement>("recent-section");
  const recent = el<HTMLUListElement>("recent");
  const results = el<HTMLUListElement>("results");
  const message = el<HTMLParagraphElement>("results-message");
  const searchBox = el<HTMLElement>("search-box");
  const dock = el<HTMLElement>("dock");
  const clearQuery = el<HTMLButtonElement>("query-clear");
  const allPlaces = el<HTMLButtonElement>("all-places");
  const thingCount = el<HTMLElement>("count-things");
  const placeCount = el<HTMLElement>("count-places");
  const detail = el<HTMLElement>("detail");

  let current: Screen = { screen: "home" };
  let homeDrawing: Drawing | undefined;
  let detailDrawing: Drawing | undefined;
  let homeTicket = 0;
  let detailTicket = 0;
  /** The screen last drawn, so a redraw of the same one does not move in again. */
  let drawn = "";

  async function read() {
    const [saved, records] = await Promise.all([
      repo.listPlaces(),
      repo.listRecords(),
    ]);

    return { places: saved, records };
  }

  /** One card per thing: its picture, name, and a line that says where (or what `under` says). */
  async function itemCards(
    items: ItemCard[],
    drawing: Drawing,
    under = (item: ItemCard) => item.placeName ?? texts.placeMissing,
  ): Promise<HTMLLIElement[]> {
    const rows: HTMLLIElement[] = [];
    for (const item of items) {
      rows.push(
        node(
          "li",
          "",
          button(
            "card-button",
            (event) => {
              rememberCard(event.currentTarget as Element);
              nav.open({ screen: "item", id: item.id });
            },
            await drawing.cover(item.coverPhotoId, item.name),
            node("strong", "", item.name),
            node("span", "sub", under(item)),
            // Drawn only where the card is a line of a list.
            icon("next"),
          ),
        ),
      );
    }

    return rows;
  }

  async function placeCardRows(
    found: PlaceCard[],
    drawing: Drawing,
  ): Promise<HTMLLIElement[]> {
    const rows: HTMLLIElement[] = [];
    for (const place of found) {
      rows.push(
        node(
          "li",
          "",
          button(
            "card-button",
            (event) => {
              rememberCard(event.currentTarget as Element);
              nav.open({ screen: "place", id: place.id });
            },
            await drawing.cover(place.photoId, place.name),
            node("strong", "", place.name),
            node("span", "sub", browseTexts.count(place.count)),
          ),
        ),
      );
    }

    return rows;
  }

  async function drawCounts(): Promise<void> {
    const data = await read();
    const counts = savedCounts(data.places, data.records);
    thingCount.textContent = browseTexts.count(counts.things);
    placeCount.textContent = browseTexts.count(counts.places);
  }

  async function drawHome(): Promise<void> {
    const ticket = ++homeTicket;
    const drawing = createDrawing(repo);
    const data = await read();
    const view = homeView(data.places, data.records, query.value);

    let placeRows: HTMLLIElement[] = [];
    let recentRows: HTMLLIElement[] = [];
    let resultRows: HTMLLIElement[] = [];
    if (view.kind === "browse") {
      placeRows = await placeCardRows(view.places, drawing);
      recentRows = await itemCards(view.recent, drawing);
    } else if (view.kind === "results") {
      resultRows = await itemCards(view.items, drawing);
    }

    const behind = await drawing.image(backdropPhotoId(view), "");

    if (ticket !== homeTicket) {
      // A newer draw started while photos were loading; drop this one.
      drawing.release();
      return;
    }
    homeDrawing?.release();
    homeDrawing = drawing;

    showBackdrop(backdrop, behind);
    emptyHome.hidden = view.kind !== "empty";
    searchBox.hidden = view.kind === "empty";
    dock.hidden = view.kind === "empty";
    browse.hidden = view.kind !== "browse";
    const counts = savedCounts(data.places, data.records);
    homeMeta.textContent = browseTexts.homeMeta(counts.places, counts.things);
    clearQuery.hidden = query.value === "";
    allPlaces.hidden = placeRows.length <= clientConfig.ui.placesInRow;
    recentSection.hidden = recentRows.length === 0;
    places.replaceChildren(...placeRows);
    recent.replaceChildren(...recentRows);
    results.replaceChildren(...resultRows);
    message.classList.toggle("count", view.kind === "results");
    message.textContent =
      view.kind === "results"
        ? browseTexts.found(view.items.length)
        : view.kind === "no-match"
          ? texts.noItemFound
          : "";
  }

  /** The picture at the top of a detail screen; a tap shows it at full size. */
  function hero(
    photo: HTMLImageElement | undefined,
    name: string,
    subtitle: string,
    placeId: string | undefined,
    short = false,
  ): HTMLElement {
    const box = node(
      "div",
      short ? "hero short" : "hero",
      backButton(nav.back),
    );
    if (photo) {
      const open = button(
        "hero-photo",
        () =>
          lightbox.open({
            src: photo.dataset.original ?? photo.src,
            title: name,
            subtitle,
          }),
        photo,
      );
      open.setAttribute("aria-label", browseTexts.openPhoto(name));
      box.append(open);
    } else if (placeId !== undefined) {
      box.append(
        button(
          "secondary",
          () => actions.addPlacePhoto(placeId),
          texts.addPhoto,
        ),
      );
    }

    return box;
  }

  async function itemScreen(
    id: string,
    drawing: Drawing,
  ): Promise<HTMLElement | undefined> {
    const data = await read();
    const view = itemView(data.places, data.records, id);
    if (!view) {
      return undefined;
    }
    const placeName = view.placeName ?? texts.placeMissing;
    const top = hero(
      await drawing.image(view.placePhotoId, placeName),
      view.name,
      placeName,
      view.placePhotoId === undefined ? view.placeId : undefined,
    );
    const own = await drawing.image(view.itemPhotoId, view.name);
    if (own) {
      const open = button(
        "inset",
        () =>
          lightbox.open({
            src: own.dataset.original ?? own.src,
            title: view.name,
            subtitle: placeName,
          }),
        own,
      );
      open.setAttribute("aria-label", browseTexts.openPhoto(view.name));
      top.append(open);
    }

    const sheet = node("div", "sheet", node("h2", "name", view.name));
    const { placeId } = view;
    sheet.append(
      placeId === undefined
        ? node("p", "when", placeName)
        : button(
            "where",
            () => nav.open({ screen: "place", id: placeId }),
            icon("pin"),
            placeName,
          ),
      node("p", "when", savedOn(view.createdAt, Date.now())),
    );
    if (view.others.length > 0) {
      const { shown, rest } = overflow(
        view.others,
        clientConfig.ui.othersInRow,
      );
      const tiles = await itemCards(shown, drawing);
      if (rest > 0 && placeId !== undefined) {
        tiles.push(
          node(
            "li",
            "",
            button(
              "card-button",
              () => nav.open({ screen: "place", id: placeId }),
              node("span", "cover", browseTexts.more(rest)),
            ),
          ),
        );
      }
      sheet.append(
        node("h3", "section", browseTexts.others(view.others.length)),
        node("ul", "small-grid", ...tiles),
      );
    }
    const choices = [];
    for (const place of moveChoices(data.places, data.records, view.id)) {
      choices.push({
        id: place.id,
        name: place.name,
        cover: await drawing.cover(place.photoId, place.name),
        current: place.current,
      });
    }
    sheet.append(...createItemControls(actions, view.id, view.name, choices));

    return node("div", "detail-body", top, sheet);
  }

  async function placeScreen(
    id: string,
    drawing: Drawing,
  ): Promise<HTMLElement | undefined> {
    const data = await read();
    const view = placeView(data.places, data.records, id);
    if (!view) {
      return undefined;
    }
    const count = browseTexts.things(view.items.length);
    const top = hero(
      await drawing.image(view.photoId, view.name),
      view.name,
      count,
      view.photoId === undefined ? view.id : undefined,
      true,
    );
    top.append(
      node(
        "div",
        view.photoId === undefined ? "hero-title plain" : "hero-title",
        node("h2", "name", view.name),
        node("p", "", view.items.length > 0 ? count : texts.placeIsEmpty),
      ),
    );
    const sheet = node(
      "div",
      "sheet",
      node(
        "ul",
        "rows",
        ...(await itemCards(view.items, drawing, (item) =>
          shortDate(item.createdAt, Date.now()),
        )),
      ),
    );
    const put = button(
      "put-here",
      () => nav.putInto(view.name, view.id),
      `+ ${browseTexts.putHere}`,
    );

    return node("div", "detail-body", top, sheet, put);
  }

  async function placesScreen(drawing: Drawing): Promise<HTMLElement> {
    const data = await read();
    const rows = await placeCardRows(
      placeChoices(data.places, data.records),
      drawing,
    );

    return node(
      "div",
      "detail-body padded",
      node(
        "div",
        "screen-head",
        backButton(nav.back),
        node("h2", "", browseTexts.allPlaces),
      ),
      node("ul", "grid", ...rows),
    );
  }

  async function drawDetail(screen: Screen): Promise<void> {
    const ticket = ++detailTicket;
    if (
      screen.screen !== "item" &&
      screen.screen !== "place" &&
      screen.screen !== "places"
    ) {
      detail.replaceChildren();
      detailDrawing?.release();
      detailDrawing = undefined;
      drawn = "";
      return;
    }
    const drawing = createDrawing(repo);
    const body =
      screen.screen === "item"
        ? await itemScreen(screen.id, drawing)
        : screen.screen === "place"
          ? await placeScreen(screen.id, drawing)
          : await placesScreen(drawing);
    if (ticket !== detailTicket) {
      drawing.release();
      return;
    }
    if (!body) {
      // It was deleted, or the address is old: there is nothing to show here.
      drawing.release();
      nav.back();
      return;
    }
    detailDrawing?.release();
    detailDrawing = drawing;
    const key = JSON.stringify(screen);
    const before = drawn;
    body.classList.toggle("entering", key !== before);
    drawn = key;
    detail.replaceChildren(body);
    // Growing out of the card takes the place of sliding in.
    if (key !== before && zoomIn(body)) {
      body.classList.replace("entering", "zooming");
    }
  }

  query.addEventListener("input", () => void drawHome());
  clearQuery.addEventListener("click", () => {
    query.value = "";
    query.focus();
    void drawHome();
  });
  allPlaces.addEventListener("click", () => nav.open({ screen: "places" }));

  return {
    show(screen) {
      // Another thing or place: clear the old one first, so it is not seen under the new name.
      if (JSON.stringify(screen) !== JSON.stringify(current)) {
        detail.replaceChildren();
        detail.scrollTop = 0;
      }
      current = screen;
      void drawDetail(screen);
      if (screen.screen === "home") {
        void drawHome();
      }
      if (screen.screen === "settings") {
        void drawCounts();
      }
    },
    async refresh() {
      await Promise.all([drawHome(), drawDetail(current), drawCounts()]);
    },
  };
}
