import { play } from "../app/motion";
import { clientConfig } from "../config";

export function lessMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Lets something sink and fade away. It stays where it was until the caller hides it. */
export function sinkAway(element: HTMLElement): Promise<void> {
  return play(
    element,
    [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: clientConfig.ui.sunk },
    ],
    clientConfig.ui.leave,
    lessMotion(),
  );
}
