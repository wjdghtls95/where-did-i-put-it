// Runs steps one after another, and keeps going when one of them fails.
// Used for the helper cards after a save: a card that cannot update must never stop the rest
// (the item is already saved, and sending it to the computer must still be asked for).
export async function runIndependently(
  steps: ReadonlyArray<() => Promise<void>>,
): Promise<void> {
  for (const step of steps) {
    try {
      await step();
    } catch {
      // A failed card is only a missing hint; the next step still runs.
    }
  }
}
