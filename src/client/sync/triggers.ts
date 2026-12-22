/** What the page offers: its window and its document, so a test can use plain event targets. */
type Page = EventTarget;
type Doc = EventTarget & { visibilityState: string };

/**
 * Asks for a run of sending at the moments it makes sense: when the app starts, when the
 * connection comes back, when the page becomes visible again, and whenever `ask` is called (for
 * example after a save). Runs that overlap are joined by the syncer. `onRun` lets the screen
 * refresh its status after each one. A failing run never breaks the page.
 */
export function wireAutoFlush(
  syncer: { requestFlush(): Promise<unknown> },
  win: Page,
  doc: Doc,
  onRun: () => void,
): { start(): Promise<void>; listen(): void; ask(): Promise<void> } {
  let listening = false;

  async function ask(): Promise<void> {
    try {
      await syncer.requestFlush();
    } catch {
      // The syncer reports its own problems; a failure here must not stop the page.
    }
    onRun();
  }

  return {
    start: ask,
    ask,
    listen() {
      if (listening) {
        return;
      }
      listening = true;
      win.addEventListener("online", () => void ask());
      doc.addEventListener("visibilitychange", () => {
        if (doc.visibilityState === "visible") {
          void ask();
        }
      });
    },
  };
}
