import { expect, test } from "@playwright/test";
import { pages } from "../e2e/pages";

// Every page of the build: one with no picture yet fails until its picture is
// made and looked at. The not-found page has no design; its picture only catches
// unwanted changes.
const names: Record<string, string> = { "/": "home", "/404": "not-found" };

for (const path of pages) {
  const name = names[path] ?? path.slice(1).replaceAll("/", "-");
  // The widths of the design's two screens.
  for (const width of [390, 1280]) {
    test(`A1: ${path} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      // The date changes every month, so the picture has the loading text.
      await page.route("**/_server-islands/**", (route) => route.abort());
      await page.goto(path);
      await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
      await page.evaluate(async () => {
        await document.fonts.ready;
        // The year of the build would change the picture every January.
        const line = document.querySelector("footer .small-print p:last-child");
        if (line) line.textContent = line.textContent.replace(/\d{4}/, "2026");
      });
      await expect(page).toHaveScreenshot(`${name}-${width}.png`, { fullPage: true });
    });
  }
}

// The states of the signup card in the design's Errors and Success screens. The
// API is faked: each is named for the answer it gives.
const states = [
  { state: "empty", address: "", status: 200 },
  { state: "incomplete", address: "name@example", status: 200 },
  { state: "failed", address: "name@example.com", status: 502 },
  { state: "limited", address: "name@example.com", status: 429 },
  { state: "capped", address: "name@example.com", status: 503 },
  { state: "sent", address: "name@example.com", status: 200 },
];

for (const { state, address, status } of states) {
  for (const width of [390, 1280]) {
    test(`A1: the signup card, ${state}, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route("**/api/subscribe", (route) =>
        route.fulfill({ status, json: { ok: status === 200 } }),
      );
      await page.goto("/");
      await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
      const card = page.locator("#newsletter");
      await card.getByRole("textbox", { name: "Email address" }).fill(address);
      await card.getByRole("textbox", { name: "Full name (optional)" }).fill("Jamie Rivera");
      await card.locator('button[type="submit"]').click();
      await expect(
        card.locator(".field-error, .alert, .signup-sent").first(),
      ).toBeVisible();
      // Off the button, so that it is not drawn as hovered.
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      await expect(card).toHaveScreenshot(`signup-${state}-${width}.png`);
    });
  }
}
