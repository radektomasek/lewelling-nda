import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const site = readFileSync("cloudflare.config.ts", "utf8");
const signup = readFileSync("worker/cloudflare.config.ts", "utf8");

test("the site is bound to the signup Worker by its name", () => {
  const bound = /bindings\.worker\(\{ worker: "([^"]+)" \}\)/.exec(site)?.[1];
  expect(bound).toBeDefined();
  expect(/^ {4}name: "([^"]+)"/m.exec(signup)?.[1]).toBe(bound);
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
