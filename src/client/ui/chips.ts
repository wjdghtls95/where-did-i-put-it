import { button } from "./dom";

/** Names to tap instead of typing. Tapping one fills the field as if it had been typed. */
export function showChips(
  box: HTMLElement,
  input: HTMLInputElement,
  names: readonly string[],
): void {
  box.replaceChildren(
    ...names.map((name) =>
      button(
        "chip",
        () => {
          input.value = name;
          input.dispatchEvent(new Event("input", { bubbles: true }));
        },
        name,
      ),
    ),
  );
}
