import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:4321";

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env["CI"],
  use: { baseURL: url },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    // --ignore-lock keeps the server in the foreground. Without it, Astro moves
    // it to the background when a coding agent runs the tests.
    command: "pnpm build && pnpm preview --port 4321 --ignore-lock",
    url,
    reuseExistingServer: false,
  },
});
