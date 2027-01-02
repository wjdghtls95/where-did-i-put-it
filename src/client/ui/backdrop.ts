/** Shows a copy of this picture, blurred by the stylesheet, or the plain warm background. */
export function showBackdrop(
  box: HTMLElement,
  picture: HTMLImageElement | undefined,
): void {
  if (!picture) {
    box.replaceChildren();
    return;
  }
  const copy = document.createElement("img");
  copy.alt = "";
  copy.src = picture.src;
  box.replaceChildren(copy);
}
