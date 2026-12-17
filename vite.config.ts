import { defineConfig } from "vite";

// "./" keeps asset paths relative, so the build works from a GitHub Pages sub-path.
export default defineConfig({
  base: "./",
  build: { outDir: "dist" },
});
