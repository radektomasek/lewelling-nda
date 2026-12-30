import { expect, type Page } from "@playwright/test";

/**
 * Waits for what arrives after the page has loaded and can change its layout:
 * the meeting date, the fonts and the pictures. Call it before measuring.
 * For a test that holds the date back, say so with `date: false`.
 */
export async function settle(page: Page, { date = true } = {}) {
  if (date && (await page.locator("#meeting").count()) > 0) {
    await expect(page.locator("#meeting time")).toBeVisible();
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode()));
  });
}
