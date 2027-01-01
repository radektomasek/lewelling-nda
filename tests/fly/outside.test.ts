/*
 * S1, asked of the real addresses from outside: pnpm test:outside. It signs nobody up
 * and changes nothing, but for the one-click test, which unsubscribes whoever
 * UNSUBSCRIBE names: a made-up subscriber, as in docs/runbook.md.
 */
import { request } from "node:https";
import { lookup } from "node:dns/promises";
import { describe, expect, test } from "vitest";
import { admin, closed, forPeople, forTheWorker, news } from "./addresses";

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

/** Sends the path exactly as written. fetch() would tidy up "/../" before sending it. */
function ask(address: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const [, host = "", path = "/"] = /^https:\/\/([^/]+)(.*)$/.exec(address) ?? [];
  return new Promise<Answer>((resolve, reject) => {
    const { method = "GET", headers = {}, body = "" } = options;
    const sent = request({ host, path, method, headers, timeout: 15_000 }, (response) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("end", () =>
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(parts) }),
      );
    });
    sent.on("timeout", () => sent.destroy(new Error("no answer")));
    sent.on("error", reject);
    sent.end(body);
  });
}

test("the email's logo loads as a PNG, without a login or a challenge", async () => {
  const { status, headers, body } = await ask(`${news}/public/static/email-logo.png`);
  expect(status).toBe(200);
  expect(headers["content-type"]).toBe("image/png");
  expect(headers["set-cookie"]).toBeUndefined();
  expect(body.subarray(1, 4).toString()).toBe("PNG");
});

test.each(closed)("closed at the public address: %s", async (path) => {
  const { status, body } = await ask(news + path);
  // Cloudflare may refuse an odd one itself.
  expect([400, 404]).toContain(status);
  expect(body.toString()).not.toMatch(/listmonk/i);
});

test("listmonk's signup page does not take a form either", async () => {
  const body = "email=name%40example.com";
  expect((await ask(`${news}/subscription/form`, { method: "POST", body })).status).toBe(404);
});

test.each(forPeople)("at the admin address, a stranger only gets Cloudflare's login: %s", async (path) => {
  const { status, headers } = await ask(admin + path);
  expect([302, 400, 401, 403, 404]).toContain(status);
  if (status === 302) {
    expect(new URL(String(headers.location)).hostname).toMatch(/\.cloudflareaccess\.com$/);
  }
});

const wrong = { "CF-Access-Client-Id": "wrong.access", "CF-Access-Client-Secret": "wrong" };
describe.each(forTheWorker)("the signup API refuses all but the Worker: %s", (path) => {
  test.each([["no token", {}], ["a wrong token", wrong]])("with %s", async (_, headers) => {
    for (const method of ["GET", "POST"]) {
      const { status, body } = await ask(admin + path, { method, headers });
      expect([401, 403], method).toContain(status);
      expect(body.toString()).not.toContain("Lewelling NDA newsletter");
    }
  });
});

test("the machine has no address at Fly.io", async () => {
  await expect(ask("https://lewelling-listmonk.fly.dev/")).rejects.toThrow();
});

// DATABASE_HOST: the host in the cluster's Connect tab, without the password.
const database = process.env["DATABASE_HOST"];
test.skipIf(!database)("the database has no public address", async () => {
  const found = await lookup(database ?? "", { all: true }).catch(() => []);
  // Fly's private network, which the internet has no way to.
  for (const { address } of found) expect(address).toMatch(/^fd/);
});

// UNSUBSCRIBE: /subscription/<campaign UUID>/<subscriber UUID>, of a made-up subscriber.
const unsubscribe = process.env["UNSUBSCRIBE"];
test.skipIf(!unsubscribe).each([
  ["with no User-Agent", {}],
  ["as an email provider does it", { "User-Agent": "Mozilla/5.0 (compatible; one-click)" }],
  ["as a script does it", { "User-Agent": "python-requests/2.32" }],
])("one click unsubscribes without a login or a challenge, %s", async (_, headers) => {
  const { status, headers: got } = await ask(news + unsubscribe, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
    body: "List-Unsubscribe=One-Click",
  });
  expect(status).toBe(200);
  expect(got["cf-mitigated"]).toBeUndefined();
  expect(got.location).toBeUndefined();
});
