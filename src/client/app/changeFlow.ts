import { runIndependently } from "./runIndependently";

/** The parts of deleting an item that happen after the question is answered "delete". */
export type DeleteSteps = {
  /** Deletes the item. True when it is now deleted, false when it was refused. May throw (store full). */
  remove: () => Promise<boolean>;
  /** Draws the list of results again. */
  redraw: () => Promise<void>;
  /** The cards that depend on what is saved (the backup reminder). Each may fail on its own. */
  refreshCards: ReadonlyArray<() => Promise<void>>;
  /** Asks for the change to be sent to the computer. */
  askToSend: () => void;
};

/**
 * - `deleted`: it is deleted and the list shows that.
 * - `deleted-not-redrawn`: it is deleted but the list could not be drawn again, so the card is
 *   still on the screen and must say so.
 * - `not-deleted`: nothing changed.
 */
export type DeleteOutcome = "deleted" | "deleted-not-redrawn" | "not-deleted";

/**
 * Deletes an item and then tidies up. Once the deletion is saved nothing after it may undo that
 * for the person: a list that cannot be drawn, a card that cannot update or a send that cannot
 * start must not keep the change from being asked for, and must not make a saved deletion look
 * like a failure.
 */
export async function runDelete(steps: DeleteSteps): Promise<DeleteOutcome> {
  try {
    if (!(await steps.remove())) {
      return "not-deleted";
    }
  } catch {
    return "not-deleted";
  }

  let outcome: DeleteOutcome = "deleted";

  try {
    await steps.redraw();
  } catch {
    outcome = "deleted-not-redrawn";
  }

  await runIndependently(steps.refreshCards);

  try {
    steps.askToSend();
  } catch {
    // Sending is tried again the next time the app asks; the deletion itself is saved.
  }

  return outcome;
}
