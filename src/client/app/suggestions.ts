import { samePlaceName } from "../../shared/domain/places";

/** The offered names that no saved place has yet. */
export function unused(
  offered: readonly string[],
  taken: readonly string[],
): string[] {
  return offered.filter(
    (name) => !taken.some((other) => samePlaceName(name, other)),
  );
}
