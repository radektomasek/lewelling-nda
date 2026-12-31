import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [{ test: { name: "site", include: ["tests/unit/**/*.test.ts"] } }, "worker"],
  },
});
