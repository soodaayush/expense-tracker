import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    // West of UTC, so tests catch code that mixes up the UTC date and the user's date.
    env: { TZ: "America/Halifax" },
  },
});
