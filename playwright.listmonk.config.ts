import { defineConfig, devices } from "@playwright/test";
import { execSync } from "node:child_process";
import { cityUrl } from "./tests/city.mjs";

// The site and signup Worker, as built, with a real listmonk. Started by
// tests/listmonk/run.mjs, which says where that is.
if (!process.env["LISTMONK_SECRETS"]) throw new Error("run this with pnpm test:listmonk");

// Workers load this file too; only the first load builds.
if (process.env["TEST_WORKER_INDEX"] === undefined) {
  const env = { ...process.env, CITY_PAGE_URL: cityUrl };
  execSync("pnpm build", { stdio: "inherit", env });
  execSync("pnpm build:signup", { stdio: "inherit", env });
}

const port = 4331;
const url = `http://localhost:${port}`;

export default defineConfig({
  forbidOnly: !!process.env["CI"],
  testDir: "tests/listmonk",
  // A folder of its own, as the other tests empty theirs.
  outputDir: "test-results/listmonk",
  use: { baseURL: url, ...devices["Desktop Chrome"] },
  // Every signup takes 5 seconds or more, on purpose.
  timeout: 60_000,
  // They share one listmonk.
  workers: 1,
  webServer: { command: `node tests/serve.mjs ${port}`, url, reuseExistingServer: false },
});
