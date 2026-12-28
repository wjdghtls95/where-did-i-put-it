import { runIndependently } from "./runIndependently";

/** The parts of changing an item (deleting it, moving it) that happen after the person says yes. */
export type ChangeSteps = {
  /** Saves the change. True when it is saved, false when it was refused. May throw (store full). */
  apply: () => Promise<boolean>;
  /** Draws the list of results again. */
  redraw: () => Promise<void>;
  /** The cards that depend on what is saved (the backup reminder). Each may fail on its own. */
  refreshCards: ReadonlyArray<() => Promise<void>>;
  /** Asks for the change to be sent to the computer. */
  askToSend: () => void;
};

/**
 * - `changed`: the change is saved and the list shows it.
 * - `changed-not-redrawn`: the change is saved but the list could not be drawn again, so the card
 *   is still on the screen and must say so.
 * - `not-changed`: nothing changed.
 */
export type ChangeOutcome = "changed" | "changed-not-redrawn" | "not-changed";

/**
 * Applies a change to an item and then tidies up. Once the change is saved nothing after it may
 * undo that for the person: a list that cannot be drawn, a card that cannot update or a send that
 * cannot start must not keep the change from being asked for, and must not make a saved change
 * look like a failure.
 */
export async function runChange(steps: ChangeSteps): Promise<ChangeOutcome> {
  try {
    if (!(await steps.apply())) {
      return "not-changed";
    }
  } catch {
    return "not-changed";
  }

  let outcome: ChangeOutcome = "changed";

  try {
    await steps.redraw();
  } catch {
    outcome = "changed-not-redrawn";
  }

  await runIndependently(steps.refreshCards);

  try {
    steps.askToSend();
  } catch {
    // Sending is tried again the next time the app asks; the change itself is saved.
  }

  return outcome;
}
