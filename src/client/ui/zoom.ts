import { type Box, zoomFrom } from "../app/motion";
import { clientConfig } from "../config";

let origin: Box | undefined;

/** Remembers where the pressed card's picture is, for the screen that opens from it. */
export function rememberCard(card: Element): void {
  origin = card.querySelector(".cover img")
    ? card.querySelector(".cover")?.getBoundingClientRect()
    : undefined;
}

/** Grows the large picture of a screen out of the remembered card. True when it did. */
export function zoomIn(screen: HTMLElement): boolean {
  const from = origin;
  origin = undefined;
  const picture = screen.querySelector<HTMLElement>(".hero-photo");
  if (
    !from ||
    !picture ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return false;
  }
  const start = zoomFrom(from, picture.getBoundingClientRect());
  if (!start) {
    return false;
  }
  picture.animate(
    [
      {
        transformOrigin: "top left",
        transform: `translate(${start.x}px, ${start.y}px) scale(${start.scaleX}, ${start.scaleY})`,
      },
      { transformOrigin: "top left", transform: "none" },
    ],
    clientConfig.ui.zoom,
  );

  return true;
}
