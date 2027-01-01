import { defineConfig } from "vitest/config";

// The live listmonk: "pnpm test:fly" builds its image and tries it in Docker, and
// "pnpm test:outside" asks the real addresses. "pnpm test" leaves both out.
export default defineConfig({
  test: { name: "fly", include: ["tests/fly/**/*.test.ts"], testTimeout: 60_000, hookTimeout: 300_000 },
});
