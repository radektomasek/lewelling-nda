import { defineConfig, devices } from "@playwright/test";
import { execSync } from "node:child_process";

// The tests list the pages of the build, so it must exist before they are read,
// which is before the server starts. Workers load this file too; only the first
// load builds.
if (process.env["TEST_WORKER_INDEX"] === undefined) {
  execSync("pnpm build", { stdio: "inherit" });
}

// Not 4321, so a running dev server does not block the tests.
const port = 4331;
const url = `http://localhost:${port}`;
// A deployed address, such as a preview, to test in place of the local server.
const deployed = process.env["BASE_URL"];

export default defineConfig({
  forbidOnly: !!process.env["CI"],
  use: { baseURL: deployed ?? url },
  // A new deployment can take a moment to reach every Cloudflare location.
  retries: deployed ? 3 : 0,
  projects: [
    { name: "chromium", testDir: "tests/e2e", use: devices["Desktop Chrome"] },
    // Screenshots are only comparable when made by the same browser on the same
    // system, so these run in the Playwright image: tests/visual/docker.sh.
    { name: "visual", testDir: "tests/visual", use: devices["Desktop Chrome"] },
  ],
  snapshotPathTemplate: "tests/visual/__screenshots__/{arg}{ext}",
  ...(!deployed && {
    webServer: {
      // --ignore-lock keeps the server in the foreground. Without it, Astro
      // moves it to the background when a coding agent runs the tests.
      command: `pnpm preview --port ${port} --ignore-lock`,
      url,
      reuseExistingServer: false,
    },
  }),
});
