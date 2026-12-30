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
