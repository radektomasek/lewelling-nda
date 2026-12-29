import { defineConfig, devices } from "@playwright/test";

// Not 4321, so a running dev server does not block the tests.
const port = 4331;
const url = `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env["CI"],
  use: { baseURL: url },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    // --ignore-lock keeps the server in the foreground. Without it, Astro moves
    // it to the background when a coding agent runs the tests.
    command: `pnpm build && pnpm preview --port ${port} --ignore-lock`,
    url,
    reuseExistingServer: false,
  },
});
