/** Starts the app: opens the storage, builds the parts and connects them to the page. */
import { createIdGenerator } from "../app/ids";
import { type App, createApp } from "../app/usecases";
import { clientConfig } from "../config";
import { toStorageError } from "../storage/errors";
import { createIndexedDbRepository } from "../storage/indexeddb";
import type { Repository } from "../storage/repository";
import { setupAddForm } from "./addForm";
import { el } from "./dom";
import { storageMessage } from "./messages";
import { createResults } from "./results";
import { setupSearch } from "./search";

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

  const search = setupSearch(createResults(app, repo));
  const form = setupAddForm(app, repo, () => search.refresh());
  await Promise.all([search.refresh(), form.start()]);
}

void start();
