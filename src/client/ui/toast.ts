import { clientConfig } from "../config";
import { el } from "./dom";

/** A short note at the bottom of the screen that goes away by itself. */
export function setupToast(): (text: string) => void {
  const box = el<HTMLParagraphElement>("toast");
  let timer: ReturnType<typeof setTimeout> | undefined;

  return (text) => {
    clearTimeout(timer);
    box.textContent = text;
    timer = setTimeout(() => {
      box.textContent = "";
    }, clientConfig.ui.toastMs);
  };
}
