import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The signup Worker against a real listmonk. Started by tests/listmonk/run.mjs, with
// "pnpm test:listmonk"; "pnpm test" leaves these out.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [cloudflareTest({ config: true })],
  test: {
    name: "listmonk",
    // Where run.mjs does what the tests ask, and the token it wants for that.
    provide: {
      controlUrl: process.env["CONTROL_URL"] ?? "",
      controlToken: process.env["CONTROL_TOKEN"] ?? "",
    },
    include: ["test-listmonk/**/*.test.ts"],
    // They share one listmonk.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
