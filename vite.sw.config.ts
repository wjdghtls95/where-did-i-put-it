import { defineConfig } from "vite";

import { clientConfig } from "./src/client/config";

// The service worker is built on its own, after the page, as one plain script.
//
// - One file with no `import`: browsers load a worker as a classic script, and not every iPhone
//   reads a module worker.
// - A fixed name (no hash): the page registers it by name, and a changed name would never be found.
// - It is added to the folder the page was built into, so the build before this one is kept.
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "dist",
    emptyOutDir: false,
    lib: {
      entry: "src/client/sw/sw.ts",
      formats: ["iife"],
      name: "WhereDidIPutItWorker",
      fileName: () => clientConfig.serviceWorker.scriptFile,
    },
  },
});
