import { el } from "./dom";
import type { Results } from "./results";
import { type SearchMode, searchPlaceholder } from "./viewModel";

/** The search box and the choice of what to search for (an item or a place). */
export function setupSearch(results: Results): { refresh(): Promise<void> } {
  const query = el<HTMLInputElement>("query");
  const itemButton = el<HTMLButtonElement>("mode-item");
  const placeButton = el<HTMLButtonElement>("mode-place");

  let mode: SearchMode = "item";
  const refresh = () => results.show(mode, query.value);

  function setMode(next: SearchMode): void {
    mode = next;
    itemButton.setAttribute("aria-pressed", String(next === "item"));
    placeButton.setAttribute("aria-pressed", String(next === "place"));
    query.placeholder = searchPlaceholder(next);
    query.setAttribute("aria-label", searchPlaceholder(next));
    void refresh();
  }

  query.addEventListener("input", () => void refresh());
  itemButton.addEventListener("click", () => setMode("item"));
  placeButton.addEventListener("click", () => setMode("place"));

  return { refresh };
}
