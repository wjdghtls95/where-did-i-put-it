import { appLink, shareApp } from "../app/shareApp";
import { el } from "./dom";
import { shareResultMessage, shareTexts } from "./messages";

/**
 * The "tell a friend" card in settings: a button that opens the phone's share sheet (or copies the
 * link), and the link itself in a field that can be pressed and copied by hand. When the app is
 * opened at an address a friend could not open (a file, a home network), the card is left out.
 */
export function setupShareApp(native: boolean): void {
  const card = el<HTMLElement>("share-app-card");
  const field = el<HTMLInputElement>("share-app-link");
  const button = el<HTMLButtonElement>("share-app-button");
  const status = el<HTMLParagraphElement>("share-app-status");

  const url = appLink(window.location, native);

  if (url === undefined) {
    card.hidden = true;

    return;
  }

  field.value = url;
  // Pressing the field selects the whole link, so it can be copied in one move.
  field.addEventListener("focus", () => field.select());

  button.addEventListener("click", async () => {
    button.disabled = true;

    try {
      status.textContent = shareResultMessage(
        await shareApp({ navigator }, { ...shareTexts(), url }),
      );
    } finally {
      button.disabled = false;
    }
  });
}
