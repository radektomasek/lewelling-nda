import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const site = readFileSync("cloudflare.config.ts", "utf8");
const signup = readFileSync("worker/cloudflare.config.ts", "utf8");

test("the site is bound to the signup Worker by its name", () => {
  const bound = /bindings\.worker\(\{ worker: (live \? .+?) \}\)/.exec(site)?.[1];
  expect(bound).toBe('live ? "lewelling-signup" : "lewelling-preview-signup"');
  expect(/^ {4}name: (.+),$/m.exec(signup)?.[1]).toBe(bound);
});

test("until P13 the live site has no address of its own", () => {
  expect(site).toContain("workersDev: !live,");
  expect(site).toContain("previewUrls: !live,");
  expect(site).not.toMatch(/domains:|triggers/);
});

// P11 opens it, once real email works. Until then no signup may look accepted.
test("the live signup Worker is closed", () => {
  expect(signup).toContain("SIGNUPS_OPEN: bindings.json(!live && listmonk !== undefined)");
});

test("the signup Worker has no public address", () => {
  expect(signup).toContain("workersDev: false");
  expect(signup).toContain("previewUrls: false");
  expect(signup).not.toMatch(/domains:|triggers/);
});

test("every answer of the signup Worker takes at least 3 seconds", () => {
  expect(signup).toContain("MIN_ANSWER_MS: bindings.json(3000)");
});

test("neither Worker logs a line per request, which would hold IP addresses", () => {
  for (const config of [site, signup]) expect(config).toContain("invocationLogs: false");
});
