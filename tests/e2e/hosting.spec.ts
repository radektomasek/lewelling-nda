/*
 * What only Cloudflare does, so only a deployed address can show it:
 * BASE_URL=https://… pnpm exec playwright test hosting --project=chromium
 * Set COMMIT too, to check that the pages were published from that commit.
 */
import { expect, test } from "@playwright/test";
import { pages } from "./pages";

const address = process.env["BASE_URL"];
test.skip(!address, "needs a deployed address in BASE_URL");

const commit = process.env["COMMIT"];

// Search engines must skip workers.dev, and must not skip the real domain.
const robots = address && new URL(address).hostname.endsWith(".workers.dev")
  ? "noindex"
  : undefined;

for (const path of pages) {
  test(`${path} is served as written, with the headers`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const headers = response.headers();
    if (commit) expect(headers["x-commit"]).toBe(commit);
    expect(headers["x-robots-tag"]).toBe(robots);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["content-security-policy"]).toBe("frame-ancestors 'none'");
    expect(headers["strict-transport-security"]).toBe("max-age=31536000");
    expect(headers["set-cookie"]).toBeUndefined();
  });
}

for (const path of pages.filter((page) => page !== "/" && page !== "/404")) {
  test(`${path}/ redirects to ${path}`, async ({ request }) => {
    const response = await request.get(`${path}/`, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers()["location"]).toBe(path);
  });
}

test("an unknown address gets the not-found page and a 404", async ({ request }) => {
  const response = await request.get("/no-such-page", { maxRedirects: 0 });
  expect(response.status()).toBe(404);
  expect(response.headers()["x-robots-tag"]).toBe(robots);
  expect(await response.text()).toContain("Go to the home page");
});

test("_headers is not served", async ({ request }) => {
  expect((await request.get("/_headers")).status()).toBe(404);
});

// After a rollback or during a deploy, a browser can ask for a file that is not
// there. It must not remember that answer.
test("a missing built file is not cached for good", async ({ request }) => {
  const response = await request.get("/_astro/no-such-file.css");
  expect(response.status()).toBe(404);
  expect(response.headers()["cache-control"]).not.toContain("immutable");
});

// Where the date came from is reported by scripts/meeting-date.mjs, not tested:
// the City's page is not ours to control.
test("the Worker renders the meeting date", async ({ page }) => {
  const island = page.waitForResponse(/\/_server-islands\//);
  await page.goto("/");
  const response = await island;
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["x-robots-tag"]).toBe("noindex");
  expect(headers["set-cookie"]).toBeUndefined();
  expect(headers["x-meeting-date"]).toMatch(/^(city$|calculated: )/);
  await expect(page.locator("#meeting time")).toBeVisible();
});
