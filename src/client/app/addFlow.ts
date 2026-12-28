// Putting something away takes steps: where (a saved place, or a new one), then what.

export type AddStep = "where" | "new" | "what";

/** The place chosen so far. A new place is not saved until the first thing is put in it. */
export type ChosenPlace = { placeName: string; placeId?: string };

/** The step to show: "what" needs a chosen place, so without one it goes back to "where". */
export function stepToShow(
  asked: AddStep,
  chosen: ChosenPlace | undefined,
): AddStep {
  return asked === "what" && (chosen?.placeName.trim() ?? "") === ""
    ? "where"
    : asked;
}
