/** The page element with this id. Fails loudly when the page and the code disagree. */
export function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`missing element #${id}`);
  }
  return found as T;
}

/** An element with a class and children. */
export function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  made.className = className;
  // Strings become text nodes, so a name is never read as markup.
  made.append(...children);

  return made;
}

/** A button that never submits a form. */
export function button(
  className: string,
  onClick: (event: MouseEvent) => void,
  ...children: (Node | string)[]
): HTMLButtonElement {
  const made = node("button", className, ...children);
  made.type = "button";
  made.addEventListener("click", onClick);

  return made;
}
