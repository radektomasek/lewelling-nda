import { defineConfig, devices } from "@playwright/test";

// Not 4321, so a running dev server does not block the tests.
const port = 4331;
const url = `http://localhost:${port}`;

export default defineConfig({
  forbidOnly: !!process.env["CI"],
  use: { baseURL: url },
  projects: [
    { name: "chromium", testDir: "tests/e2e", use: devices["Desktop Chrome"] },
    // Screenshots are only comparable when made by the same browser on the same
    // system, so these run in the Playwright image: tests/visual/docker.sh.
    { name: "visual", testDir: "tests/visual", use: devices["Desktop Chrome"] },
  ],
  snapshotPathTemplate: "tests/visual/__screenshots__/{arg}{ext}",
  webServer: {
    // --ignore-lock keeps the server in the foreground. Without it, Astro moves
    // it to the background when a coding agent runs the tests.
    command: `pnpm build && pnpm preview --port ${port} --ignore-lock`,
    url,
    reuseExistingServer: false,
  },
});
