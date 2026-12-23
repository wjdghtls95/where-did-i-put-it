/** Starts the app: opens the storage, builds the parts and connects them to the page. */
import { createIdGenerator } from "../app/ids";
import { type App, createApp } from "../app/usecases";
import { clientConfig } from "../config";
import { toStorageError } from "../storage/errors";
import { createIndexedDbRepository } from "../storage/indexeddb";
import type { Repository } from "../storage/repository";
import { unconfiguredSink } from "../sync/sink";
import { createSyncer } from "../sync/syncer";
import { wireAutoFlush } from "../sync/triggers";
import { setupAddForm } from "./addForm";
import { setupBackupPanel } from "./backupPanel";
import { el } from "./dom";
import { setupLightbox } from "./lightbox";
import { storageMessage } from "./messages";
import { pickPlacePhoto } from "./pickPlacePhoto";
import { registerServiceWorker } from "./registerServiceWorker";
import { createResults } from "./results";
import { setupSearch } from "./search";
import { setupSyncPanel } from "./syncPanel";
import { setupTabs } from "./tabs";

async function start(): Promise<void> {
  let repo: Repository;
  let app: App;
  try {
    repo = await createIndexedDbRepository(clientConfig.storage.dbName);
    app = createApp(repo, {
      newId: createIdGenerator(crypto),
      now: () => Date.now(),
    });
  } catch (err) {
    el<HTMLParagraphElement>("message").textContent = storageMessage(
      toStorageError(err).kind,
    );
    return;
  }

  // No server can be paired yet, so the sink is "not configured": items queue up but nothing is sent.
  const syncer = createSyncer({
    repo,
    sink: unconfiguredSink,
    now: () => Date.now(),
    delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const panel = setupSyncPanel(syncer);
  const auto = wireAutoFlush(syncer, window, document, () => {
    void panel.refresh();
  });
  panel.onSendNow(() => void auto.ask());

  const lightbox = setupLightbox();
  let refreshResults: () => Promise<void> = async () => undefined;
  const search = setupSearch(
    createResults(app, repo, {
      openPhoto: (photo) => lightbox.open(photo),
      addPlacePhoto: (placeId) =>
        pickPlacePhoto(app, placeId, async () => {
          await refreshResults();
          void auto.ask();
        }),
    }),
  );
  refreshResults = search.refresh;
  const form = setupAddForm(app, repo, async () => {
    await search.refresh();
    void auto.ask();
  });
  // Data brought in from a backup shows in the lists and is queued to be sent like anything saved.
  setupBackupPanel(repo, async () => {
    await search.refresh();
    await form.start();
    void auto.ask();
  });
  const tabs = setupTabs((tab) => {
    if (tab === "settings") {
      void panel.refresh();
    }
  });
  tabs.select("find");
  auto.listen();
  await Promise.all([search.refresh(), form.start(), auto.start()]);
}

void start();

// The worker is registered after the page has loaded, so saving its files never slows the opening.
window.addEventListener("load", () => {
  void registerServiceWorker({
    navigator,
    enabled: import.meta.env.PROD,
    scriptUrl: `./${clientConfig.serviceWorker.scriptFile}`,
  });
});
