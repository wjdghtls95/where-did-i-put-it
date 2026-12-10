import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // No unit tests exist yet. They are added test-first in the following changes.
    passWithNoTests: true,
  },
});
