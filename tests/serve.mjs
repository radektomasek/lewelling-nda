/*
 * What the browser tests and Lighthouse run against: the built site, and a
 * stand-in for the City's page. Build with CITY_PAGE_URL set to cityUrl first.
 *   node tests/serve.mjs <port>
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { userAgent } from "../src/lib/meeting.ts";
import { announced, announcedDay } from "./city-date.mjs";
import { cityPort } from "./city.mjs";

const saved = readFileSync(new URL("./fixtures/city-page.html", import.meta.url), "utf8");

const city = createServer((request, response) => {
  // Like the City, but stricter: any other User-Agent is refused.
  if (request.headers["user-agent"] !== userAgent) return response.writeHead(403).end();
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(saved.replace("Wednesday, January 13, 2027", announced(announcedDay())));
});

// The site starts only once the stand-in is up, so a busy port leaves nothing
// behind. Astro is run directly, so that stopping this stops it too.
city.listen(cityPort, () => {
  const site = spawn(
    process.execPath,
    // --ignore-lock keeps the server in the foreground. Without it, Astro moves it
    // to the background when a coding agent runs the tests.
    ["node_modules/astro/bin/astro.mjs", "preview", "--port", process.argv[2], "--ignore-lock"],
    { stdio: "inherit" },
  );
  site.on("exit", (code) => process.exit(code ?? 1));
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => site.kill(signal));
});
