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

  function close(): void {
    box.hidden = true;
    image.removeAttribute("src");
  }

  el<HTMLButtonElement>("lightbox-close").addEventListener("click", close);
  box.addEventListener("click", (event) => {
    // A tap on the picture itself keeps it open; a tap anywhere else closes it.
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
      el<HTMLButtonElement>("lightbox-close").focus();
    },
  };
}
