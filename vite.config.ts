import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// The version is written once, in package.json, and handed to the app when it is built.
const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

// "./" keeps asset paths relative, so the build works from a GitHub Pages sub-path.
export default defineConfig({
  base: "./",
  build: { outDir: "dist" },
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(version) },
});
