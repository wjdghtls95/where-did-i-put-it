const SVG = "http://www.w3.org/2000/svg";

/** The small line drawings used beside words. Their shapes are in the page, as `icon-<name>`. */
export type IconName = "pin" | "move" | "trash" | "camera" | "next";

/** A drawing that only decorates the words beside it, so screen readers skip it. */
export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", `#icon-${name}`);
  svg.append(use);

  return svg;
}
