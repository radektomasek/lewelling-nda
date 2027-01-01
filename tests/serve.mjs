/*
 * What the browser tests and Lighthouse run against: the built site and signup
 * Worker, and stand-ins for the City's page and listmonk. Build first, with
 * CITY_PAGE_URL set to cityUrl and with signupEnv: see playwright.config.ts.
 *   node tests/serve.mjs <port>
 * With LISTMONK_URL set, that listmonk is used and not the stand-in.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { userAgent } from "../src/lib/meeting.ts";
import { announced, announcedDay } from "./city-date.mjs";
import { cityPort } from "./city.mjs";
import { serveListmonk, signupEnv } from "./listmonk.mjs";

const saved = readFileSync(new URL("./fixtures/city-page.html", import.meta.url), "utf8");

const city = createServer((request, response) => {
  // Like the City, but stricter: any other User-Agent is refused.
  if (request.headers["user-agent"] !== userAgent) return response.writeHead(403).end();
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(saved.replace("Wednesday, January 13, 2027", announced(announcedDay())));
});

const listening = new Promise((resolve, reject) => {
  city.once("error", reject);
  city.listen(cityPort, resolve);
});

// How the two Workers find each other. Its own folder, so that a dev server that
// is also running is not mistaken for either.
const registry = mkdtempSync(join(tmpdir(), "lewelling-workers-"));
const real = process.env["LISTMONK_URL"] !== undefined;
const env = {
  ...process.env,
  ...(!real && signupEnv),
  CLOUDFLARE_DEV_REGISTRY_PATH: registry,
};

const running = [];
function stop(code) {
  for (const child of running) child.kill();
  rmSync(registry, { recursive: true, force: true });
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));

/** Runs a tool directly, so that stopping this stops it too. */
function start(tool, ...args) {
  const child = spawn(process.execPath, [tool, ...args], { stdio: "inherit", env });
  child.on("exit", (code) => stop(code ?? 1));
  running.push(child);
}

// The Workers start only once the stand-ins are up, so a busy port leaves nothing
// behind.
await Promise.all([listening, !real && serveListmonk()]);
start("node_modules/vite/bin/vite.js", "preview", "worker", "--port", "4334", "--strictPort");
// --ignore-lock keeps the server in the foreground. Without it, Astro moves it
// to the background when a coding agent runs the tests.
start("node_modules/astro/bin/astro.mjs", "preview", "--port", process.argv[2], "--ignore-lock");
