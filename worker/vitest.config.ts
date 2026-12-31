import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The tests run inside Cloudflare's own runtime, with the Worker as configured.
export default defineConfig({
  plugins: [cloudflareTest({ config: true })],
  test: { name: "worker", include: ["test/**/*.test.ts"] },
});
