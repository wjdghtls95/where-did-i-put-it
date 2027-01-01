/** Starts the app: opens the storage, builds the parts and connects them to the page. */

import { sharedConfig } from "../../shared/config";
import { readAppVersion } from "../app/appVersion";
import type { Screen } from "../app/browse";
import { runChange } from "../app/changeFlow";
import { createIdGenerator } from "../app/ids";
import { createInstallOffer } from "../app/installOffer";
import { isNativeApp } from "../app/nativeApp";
import { runIndependently } from "../app/runIndependently";
import { type App, createApp, type MoveRecordError } from "../app/usecases";
import { clientConfig } from "../config";
import { toStorageError } from "../storage/errors";
import { createIndexedDbRepository } from "../storage/indexeddb";
import type { Repository } from "../storage/repository";
import { browserFetch } from "../sync/browserFetch";
import { restoreConnectionSafely } from "../sync/connect";
import type { Connection } from "../sync/connection";
import { createHttpSink } from "../sync/httpSink";
import { takeLinkFromAddress, watchForPairingLinks } from "../sync/pairingLink";
import { sha256Hex } from "../sync/sha256";
import { unconfiguredSink } from "../sync/sink";
import { createSwitchableSink } from "../sync/switchableSink";
import { createSyncer } from "../sync/syncer";
import { wireAutoFlush } from "../sync/triggers";
import { setupAddForm } from "./addForm";
import { setupBackupPanel } from "./backupPanel";
import { setupBackupReminder } from "./backupReminder";
import { setupCompactTitle } from "./compactTitle";
import { setupConnectionPanel } from "./connectionPanel";
import { el } from "./dom";
import { feelPresses } from "./haptics";
import { setupInstallHint } from "./installHint";
import { appStorageMessage, backupHintText, storageMessage } from "./messages";
import { setupOnboarding } from "./onboarding";
import { pickPlacePhoto } from "./pickPlacePhoto";
import { registerServiceWorker } from "./registerServiceWorker";
import { setupRouter } from "./router";
import { createScreens } from "./screens";
import { setupShareApp } from "./shareApp";
import { setupSyncPanel } from "./syncPanel";
import { setupToast } from "./toast";
import { setupVersion } from "./version";

async function start(): Promise<void> {
  // The installed app (not a web page) says a few things differently and needs no install hint.
  const native = isNativeApp(window);
  // Listening for Chrome's install offer comes before anything slow (opening the storage and so
  // on), because an offer sent while nothing listens is lost.
  const installOffer = createInstallOffer(window);

  // First of all: a pairing link in the address holds a one-time code, so it is taken out of the
  // address bar and the history before anything else can happen.
  const openedLink = takeLinkFromAddress(window);

  let repo: Repository;
  let app: App;
  try {
    repo = await createIndexedDbRepository(clientConfig.storage.dbName);
    app = createApp(repo, {
      newId: createIdGenerator(crypto),
      now: () => Date.now(),
    });
  } catch (err) {
    el<HTMLParagraphElement>("message").textContent = (
      native ? appStorageMessage : storageMessage
    )(toStorageError(err).kind);
    return;
  }

  // Items an older version deleted whole forget their name and photo now, before anything exists
  // that could send them. A store that refuses must not keep the app from opening.
  await runIndependently([async () => void (await app.forgetDeleted())]);

  // Until the phone is paired the sink is "not configured": items queue up but nothing is sent.
  const sink = createSwitchableSink(unconfiguredSink);
  const makeSink = (connection: Connection) =>
    createHttpSink({
      baseUrl: connection.server,
      token: connection.token,
      fetch: browserFetch,
      sha256: (bytes) => sha256Hex(bytes, crypto.subtle),
    });
  // Sending is an extra: if getting ready for it fails, the app still opens (settings says so).
  const restored = await restoreConnectionSafely(repo, sink, makeSink);

  const syncer = createSyncer({
    repo,
    sink,
    now: () => Date.now(),
    delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  const panel = setupSyncPanel(syncer);
  const auto = wireAutoFlush(syncer, window, document, () => {
    void panel.refresh();
  });
  panel.onSendNow(() => void auto.ask());

  // Asks a phone that has not added the app to its home screen to do so (not shown on a computer).
  const installHint = setupInstallHint(
    repo,
    { navigator, window, now: () => Date.now(), native },
    installOffer,
  );

  // Asks for a backup file when items are saved and none is recent (the install hint comes first).
  const backupReminder = setupBackupReminder({
    repo,
    native,
    goToSettings: () => router.open({ screen: "settings" }),
    now: () => Date.now(),
  });

  setupShareApp(native);
  el<HTMLParagraphElement>("backup-hint").textContent = backupHintText(native);

  // Says this is a beta, and which version, so a person who reports a problem can name it.
  setupVersion(readAppVersion(import.meta.env.VITE_APP_VERSION));

  let refreshResults: () => Promise<void> = async () => undefined;
  const screens = createScreens(
    repo,
    {
      addPlacePhoto: (placeId) =>
        pickPlacePhoto(app, placeId, async () => {
          await refreshResults();
          void auto.ask();
        }),
      // Once a deletion or a move is saved, nothing after it may stop the change from being sent.
      deleteItem: (recordId) =>
        runChange({
          apply: async () => (await app.deleteRecord(recordId)).ok,
          redraw: () => refreshResults(),
          refreshCards: [() => backupReminder.refresh()],
          askToSend: () => void auto.ask(),
        }),
      moveItem: async (recordId, placeName, placeId) => {
        let error: MoveRecordError | undefined;
        const outcome = await runChange({
          apply: async () => {
            const moved = await app.moveRecord(recordId, placeName, placeId);
            if (!moved.ok) {
              error = moved.error;
            }
            return moved.ok;
          },
          redraw: () => refreshResults(),
          refreshCards: [],
          askToSend: () => void auto.ask(),
        });

        return error === undefined ? { outcome } : { outcome, error };
      },
    },
    {
      open: (screen) => router.open(screen),
      back: () => router.back(),
      putInto: (placeName, placeId) => form.beginAt(placeName, placeId),
    },
  );
  refreshResults = () => screens.refresh();
  const addNav = {
    open: (screen: Screen) => router.open(screen),
    home: () => router.home(),
    notify: setupToast(),
  };
  const form = setupAddForm(app, repo, addNav, async () => {
    await screens.refresh();
    // The first saved item changes what the install hint must say, and may call for a backup.
    // A card that fails to update must not keep the item from being sent.
    await runIndependently([
      () => installHint.refresh(),
      () => backupReminder.refresh(),
    ]);
    void auto.ask();
  });
  // Data brought in from a backup shows in the lists and is queued to be sent like anything saved.
  setupBackupPanel(
    repo,
    async () => {
      await screens.refresh();
      await form.start();
      await runIndependently([
        () => installHint.refresh(),
        () => backupReminder.refresh(),
      ]);
      void auto.ask();
    },
    () => backupReminder.refresh(),
  );
  const connection = setupConnectionPanel({
    repo,
    sink,
    fetch: browserFetch,
    makeSink,
    deviceName: sharedConfig.sync.pairing.defaultName,
    sendingNotReady: restored === "failed",
    idle: () => syncer.idle(),
    onChanged: () => {
      void panel.refresh();
      void auto.ask();
    },
  });
  const showInstall = el<HTMLButtonElement>("show-install");
  showInstall.addEventListener("click", () => {
    installHint.reopen();
    router.home();
  });
  const router = setupRouter((screen) => {
    screens.show(screen);
    if (screen.screen === "add") {
      form.show(screen.step);
    }
    if (screen.screen === "settings") {
      showInstall.hidden = !installHint.offered();
      void panel.refresh();
      void connection.refresh();
      // The "last backup" line is in this screen.
      void backupReminder.refresh();
    }
  });
  router.start();
  setupCompactTitle();
  feelPresses();
  el<HTMLButtonElement>("dock-places").addEventListener("click", () =>
    router.open({ screen: "places" }),
  );
  el<HTMLButtonElement>("dock-search").addEventListener("click", () =>
    el<HTMLInputElement>("query").focus(),
  );
  for (const id of ["open-add", "first-add"]) {
    el<HTMLButtonElement>(id).addEventListener("click", () => form.begin());
  }

  // The same for a link opened in the tab that is already open: only the "#" changes then.
  watchForPairingLinks(window, (link) => {
    connection.offer(link);
    router.open({ screen: "settings" });
  });

  // A link that was opened is only offered: a person checks the computer it names and taps "연결".
  if (openedLink !== undefined) {
    connection.offer(openedLink);
    router.open({ screen: "settings" });
  }
  auto.listen();
  // A person who came by a pairing link has something else to do first.
  if (openedLink === undefined) {
    await runIndependently([
      () =>
        setupOnboarding(app, repo, async () => {
          await screens.refresh();
          await form.start();
          void auto.ask();
        }),
    ]);
  }
  await Promise.all([form.start(), auto.start(), backupReminder.refresh()]);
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
