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

// The preview has no listmonk, so no signup there can work, and none may look as
// if it did. That includes the traps, which pretend to succeed on the real site.
test.describe("the preview accepts no signup", () => {
  test.skip(
    !address || !/(^|-)lewelling-preview\./.test(new URL(address).hostname),
    "only the preview may be sent signups",
  );
  /** The signup Worker takes 3 seconds or more to answer, on purpose. */
  const slow = { timeout: 10_000 };
  const signup = { email: "name@example.com", name: "", website: "", seconds: 30 };

  for (const [what, fields] of [
    ["a signup", {}],
    ["one with the honeypot filled", { website: "https://spam.example" }],
    ["one sent at once", { seconds: 0 }],
  ] as const) {
    test(`${what} gets a 502`, async ({ request }) => {
      const response = await request.post("/api/subscribe", {
        headers: { Origin: new URL(address ?? "").origin },
        data: { ...signup, ...fields },
      });
      expect(response.status()).toBe(502);
      expect(await response.json()).toEqual({ ok: false });
    });
  }

  test("the form says it could not sign you up", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
    await page.getByRole("textbox", { name: "Email address" }).fill(signup.email);
    await page.getByRole("button", { name: "Subscribe" }).click();
    await expect(page.locator("#newsletter").getByRole("alert")).toContainText(
      "We couldn't sign you up.",
      slow,
    );
    await expect(page.getByText("Check your inbox")).toHaveCount(0);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the form leads to the problem page", async ({ page }) => {
      await page.goto("/");
      await page.getByRole("textbox", { name: "Email address" }).fill(signup.email);
      await page.getByRole("button", { name: "Subscribe" }).click();
      await expect(page).toHaveURL(/\/signup-problem$/, slow);
    });
  });
});
