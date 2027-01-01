/*
 * Runs one part of the tests that need a real listmonk, on a fresh copy of its own
 * that is deleted afterwards. The parts use different ports, so "worker" and
 * "browser" can run side by side. Needs Docker.
 *   node tests/listmonk/run.mjs worker | browser | time
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Stack } from "../../infra/local/stack.mjs";
import { serveControl } from "./control.mjs";
import { measure } from "./time.mjs";

const parts = {
  worker: { port: 9010, mailPort: 8035, run: runWorker },
  browser: { port: 9020, mailPort: 8045, run: runBrowser },
  time: { port: 9030, mailPort: 8055, run: measure },
};
const name = process.argv[2];
const part = Object.hasOwn(parts, name ?? "") ? parts[name] : undefined;
if (!part) {
  console.error("Use: node tests/listmonk/run.mjs worker | browser | time");
  process.exit(1);
}

// New passwords for every run, in a folder only this user can open.
const secrets = mkdtempSync(join(tmpdir(), "lewelling-listmonk-"));
const stack = new Stack({
  project: `lewelling-listmonk-test-${name}`,
  port: part.port,
  mailPort: part.mailPort,
  secrets,
});

let child;
let stopping = false;
async function clean() {
  if (stopping) return;
  stopping = true;
  child?.kill();
  await stack.down({ erase: true }).catch((error) => console.error(error.message));
  rmSync(secrets, { recursive: true, force: true });
}
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => void clean().then(() => process.exit(1)));
}

try {
  // Left over if an earlier run was killed. Its passwords are gone.
  await stack.down({ erase: true });
  await stack.up();
  await stack.clear();
  process.exitCode = await part.run(stack);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await clean();
}

/** The Worker's own code in Cloudflare's runtime, where a test can move its clock. */
async function runWorker() {
  const control = await serveControl(stack);
  Object.assign(process.env, { CONTROL_URL: control.url, CONTROL_TOKEN: control.token });
  try {
    return await run("node_modules/vitest/vitest.mjs", "run", "--config", "worker/vitest.listmonk.config.ts");
  } finally {
    control.close();
  }
}

/** The built site and signup Worker, in a browser. */
async function runBrowser() {
  Object.assign(process.env, {
    LISTMONK_URL: stack.url,
    LISTMONK_LIST: stack.list,
    HASH_KEY: randomBytes(32).toString("hex"),
    LISTMONK_SECRETS: secrets,
  });
  return run("node_modules/@playwright/test/cli.js", "test", "--config", "playwright.listmonk.config.ts");
}

function run(tool, ...args) {
  return new Promise((resolve, reject) => {
    child = spawn(process.execPath, [tool, ...args, ...process.argv.slice(3)], { stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}
