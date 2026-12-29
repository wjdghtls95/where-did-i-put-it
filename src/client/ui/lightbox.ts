import { el } from "./dom";

export type Lightbox = {
  /** Shows a photo at full size with a title and a line under it. */
  open(source: { src: string; title: string; subtitle: string }): void;
};

/** The full-size view of a photo. Closes with the button, a tap outside the photo, or Escape. */
export function setupLightbox(): Lightbox {
  const box = el<HTMLDivElement>("lightbox");
  const image = el<HTMLImageElement>("lightbox-image");
  const title = el<HTMLElement>("lightbox-title");
  const subtitle = el<HTMLElement>("lightbox-subtitle");

  // A reload with a photo open leaves its mark in the history; no photo is open now.
  if (history.state?.photo) {
    const { photo: _, ...screen } = history.state;
    history.replaceState(screen, "");
  }

  function hide(): void {
    box.hidden = true;
    image.removeAttribute("src");
  }

  /** Opening added a step to the history; closing takes it back. */
  function close(): void {
    // Hidden at once, so a second call before "back" has happened cannot go back twice.
    if (box.hidden) {
      return;
    }
    hide();
    if (history.state?.photo) {
      history.back();
    }
  }
  window.addEventListener("popstate", (event) => {
    if (!event.state?.photo) {
      hide();
    }
  });

  box.addEventListener("click", (event) => {
    // A tap on the picture itself keeps it open; a tap anywhere else, the close button too, closes.
    if (event.target !== image) {
      close();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !box.hidden) {
      close();
    }
  });

  return {
    open({ src, title: heading, subtitle: line }) {
      image.src = src;
      image.alt = heading;
      title.textContent = heading;
      subtitle.textContent = line;
      box.hidden = false;
      // The same screen with a mark: the router sees nothing to redraw when it is taken back.
      history.pushState({ ...history.state, photo: true }, "");
      el<HTMLButtonElement>("lightbox-close").focus();
    },
  };
}
