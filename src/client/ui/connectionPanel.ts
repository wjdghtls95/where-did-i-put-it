import { toStorageError } from "../storage/errors";
import type { Repository } from "../storage/repository";
import { connectWithLink, disconnect } from "../sync/connect";
import type { Connection } from "../sync/connection";
import { loadConnection } from "../sync/connection";
import { parsePairingLink } from "../sync/pairingLink";
import type { RemoteSink } from "../sync/sink";
import type { SwitchableSink } from "../sync/switchableSink";
import { el } from "./dom";
import {
  connectConfirmMessage,
  connectionStatusMessage,
  linkPreviewMessage,
  pairingErrorMessage,
  storageMessage,
  texts,
} from "./messages";

export type ConnectionPanelDeps = {
  repo: Repository;
  sink: SwitchableSink;
  fetch: typeof globalThis.fetch;
  makeSink: (connection: Connection) => RemoteSink;
  deviceName: string;
  /** True when getting ready to send failed at the start; settings then says so. */
  sendingNotReady: boolean;
  /** Resolves when no send is going on. */
  idle: () => Promise<void>;
  /** Runs after the phone was paired or disconnected, so the sending status and the queue follow. */
  onChanged: () => void;
};

/**
 * The connection part of settings: paste a link to pair, or disconnect. Nothing connects by itself:
 * even a link opened from outside only fills the field, and a person taps "연결" after seeing
 * which computer it names.
 */
export function setupConnectionPanel(deps: ConnectionPanelDeps): {
  /** Writes the current connection on the screen. */
  refresh(): Promise<void>;
  /** Puts a link in the field and tells the person to check it, without connecting. */
  offer(link: string): void;
} {
  const status = el<HTMLParagraphElement>("connection-status");
  const field = el<HTMLInputElement>("pair-link");
  const connect = el<HTMLButtonElement>("pair-connect");
  const disconnectButton = el<HTMLButtonElement>("pair-disconnect");
  const message = el<HTMLParagraphElement>("pair-message");
  const preview = el<HTMLParagraphElement>("pair-preview");

  // True only until the phone is paired or disconnected: after either, sending was set up afresh.
  let notReady = deps.sendingNotReady;

  /** Names the computer the link in the field points at, so it can be read before connecting. */
  function showPreview(): void {
    const text = field.value.trim();

    preview.textContent = linkPreviewMessage(
      text === "" ? undefined : parsePairingLink(text),
    );
  }

  field.addEventListener("input", showPreview);

  async function refresh(): Promise<void> {
    const connection = await loadConnection(deps.repo);

    status.textContent = connectionStatusMessage(connection, notReady);
    disconnectButton.hidden = connection === undefined;
  }

  connect.addEventListener("click", async () => {
    // The last look before anything is sent: which computer will get the items and photos.
    const link = parsePairingLink(field.value);

    if (link.ok && !window.confirm(connectConfirmMessage(link.value.server))) {
      return;
    }

    connect.disabled = true;
    message.textContent = texts.pairing;

    try {
      const result = await connectWithLink(deps, field.value);

      if (result.ok) {
        // The link is one-time: leaving it in the field would only invite a second, failing try.
        field.value = "";
        notReady = false;
        showPreview();
        message.textContent = texts.paired;
        await refresh();
        deps.onChanged();
      } else {
        message.textContent = pairingErrorMessage(result.error);
      }
    } catch (err) {
      message.textContent = storageMessage(toStorageError(err).kind);
    } finally {
      connect.disabled = false;
    }
  });

  disconnectButton.addEventListener("click", async () => {
    if (!window.confirm(texts.confirmDisconnect)) {
      return;
    }

    try {
      await disconnect(deps.repo, deps.sink);
      notReady = false;
      message.textContent = texts.disconnected;
      await refresh();
      deps.onChanged();
    } catch (err) {
      message.textContent = storageMessage(toStorageError(err).kind);
    }
  });

  return {
    refresh,
    offer(link) {
      // The field is inside the folded advanced part, so the part is opened.
      el<HTMLDetailsElement>("advanced").open = true;
      field.value = link;
      showPreview();
      message.textContent = texts.checkLinkThenConnect;
    },
  };
}
