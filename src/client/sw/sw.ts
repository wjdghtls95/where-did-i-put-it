import { clientConfig } from "../config";
import { createServiceWorker, type WorkerScope } from "./worker";

// The entry point of the service worker. It is built on its own into `sw.js` (see
// vite.sw.config.ts) and only connects the logic in worker.ts to the browser's worker scope.
createServiceWorker(self as unknown as WorkerScope, clientConfig.serviceWorker);
