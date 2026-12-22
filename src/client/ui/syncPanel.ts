import type { Syncer } from "../sync/syncer";
import { el } from "./dom";
import { syncStatusMessage } from "./messages";

/** The line about sending to the user's own computer, and its two buttons. */
export function setupSyncPanel(syncer: Syncer): {
  /** Writes the current status on the screen. */
  refresh(): Promise<void>;
  /** Asks for a run of sending now. Set by the caller that wires the triggers. */
  onSendNow: (handler: () => void) => void;
} {
  const line = el<HTMLParagraphElement>("sync-status");
  const sendNow = el<HTMLButtonElement>("sync-now");
  const retry = el<HTMLButtonElement>("sync-retry");

  async function refresh(): Promise<void> {
    const status = await syncer.status();
    line.textContent = syncStatusMessage(status);
    retry.hidden = status.blocked === 0;
  }

  retry.addEventListener("click", () => {
    void syncer
      .retryBlocked()
      .then(() => syncer.requestFlush())
      .then(refresh);
  });

  return {
    refresh,
    onSendNow(handler) {
      sendNow.addEventListener("click", handler);
    },
  };
}
