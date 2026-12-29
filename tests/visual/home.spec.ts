import { expect, test } from "@playwright/test";

// The widths of the design's two screens.
for (const width of [390, 1280]) {
  test(`A1: the landing page at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
    await page.evaluate(async () => {
      await document.fonts.ready;
      // The year of the build would change the picture every January.
      const line = document.querySelector("footer .small-print p:last-child");
      if (line) line.textContent = line.textContent.replace(/\d{4}/, "2026");
    });
    await expect(page).toHaveScreenshot(`home-${width}.png`, { fullPage: true });
  });
}
